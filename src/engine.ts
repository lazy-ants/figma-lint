import { type LintConfig, emptyConfig } from "./config.js";
import { compileGlob, matchesAny } from "./glob.js";
import { deepLink } from "./link.js";
import type { Rule, RuleContext } from "./rule.js";
import { allRules } from "./rules/index.js";
import { type Visit, pathOf, walk } from "./traverse.js";
import type { Finding, FigmaFile, RuleLevel, Severity } from "./types.js";

export interface LintOptions {
  /** When set, findings carry a deep link into Figma. */
  fileKey?: string;
  /** Defaults to every built-in rule. */
  rules?: Rule[];
}

export interface LintResult {
  findings: Finding[];
  stats: {
    nodes: number;
    errors: number;
    warnings: number;
    byRule: Record<string, number>;
  };
}

interface IgnoreState {
  all: boolean;
  rules: ReadonlySet<string>;
}

const NO_IGNORE: IgnoreState = { all: false, rules: new Set() };
const MARKER = /@lint-ignore(?:[ \t]+([a-z0-9-]+(?:[ \t]*,[ \t]*[a-z0-9-]+)*))?/gi;

/**
 * Reads `@lint-ignore rule-a, rule-b` markers from a layer name. A marker without rule ids, or with
 * the id "all", ignores every rule. Unknown ids simply have no effect.
 */
export function parseIgnoreMarkers(name: string): { all: boolean; rules: string[] } {
  const result = { all: false, rules: [] as string[] };
  for (const match of name.matchAll(MARKER)) {
    const list = match[1];
    if (list === undefined) {
      result.all = true;
      continue;
    }
    for (const id of list.split(",").map((s) => s.trim().toLowerCase())) {
      if (id === "all") result.all = true;
      else result.rules.push(id);
    }
  }
  return result;
}

/** The effective level of a rule once the config is applied. */
export function levelOf(rule: Rule, config: LintConfig): RuleLevel {
  return config.rules[rule.id] ?? rule.severity;
}

export function resolveOptions(rule: Rule, config: LintConfig): Record<string, number> {
  const resolved: Record<string, number> = {};
  for (const [name, spec] of Object.entries(rule.options)) resolved[name] = config.options[rule.id]?.[name] ?? spec.default;
  return resolved;
}

export function lint(file: FigmaFile, config: LintConfig = emptyConfig(), options: LintOptions = {}): LintResult {
  const rules = (options.rules ?? allRules).filter((rule) => levelOf(rule, config) !== "off");
  const findings: Finding[] = [];
  const stats: LintResult["stats"] = { nodes: 0, errors: 0, warnings: 0, byRule: {} };
  const ignoreGlobs = config.ignore.map(compileGlob);
  const ignoreStates = new WeakMap<Visit, IgnoreState>();
  const stateStore = new Map<string, unknown>();

  const isIgnored = (visit: Visit, ruleId: string): boolean => {
    const state = ignoreStates.get(visit) ?? NO_IGNORE;
    return state.all || state.rules.has(ruleId);
  };

  const contexts = new Map<string, RuleContext>();
  for (const rule of rules) {
    const severity = levelOf(rule, config) as Severity;
    const ruleOptions = resolveOptions(rule, config);
    contexts.set(rule.id, {
      file,
      options: ruleOptions,
      report(visit, message) {
        if (isIgnored(visit, rule.id)) return;
        const finding: Finding = {
          rule: rule.id,
          severity,
          message,
          nodeId: visit.node.id,
          nodeName: visit.node.name,
          nodeType: visit.node.type,
          path: pathOf(visit),
        };
        if (options.fileKey) finding.link = deepLink(options.fileKey, visit.node.id);
        findings.push(finding);
        if (severity === "error") stats.errors++;
        else stats.warnings++;
        stats.byRule[rule.id] = (stats.byRule[rule.id] ?? 0) + 1;
      },
      state<T>(init: () => T): T {
        if (!stateStore.has(rule.id)) stateStore.set(rule.id, init());
        return stateStore.get(rule.id) as T;
      },
    });
  }

  for (const visit of walk(file.document)) {
    stats.nodes++;
    const inherited = visit.parent ? (ignoreStates.get(visit.parent) ?? NO_IGNORE) : NO_IGNORE;
    const markers = parseIgnoreMarkers(visit.node.name);
    const byGlob = matchesAny(ignoreGlobs, visit.node.name);
    ignoreStates.set(
      visit,
      inherited.all && !markers.rules.length
        ? inherited
        : { all: inherited.all || markers.all || byGlob, rules: new Set([...inherited.rules, ...markers.rules]) },
    );
    for (const rule of rules) {
      if (!rule.check || (visit.hidden && !rule.includeHidden)) continue;
      rule.check(visit, contexts.get(rule.id) as RuleContext);
    }
  }
  for (const rule of rules) rule.finish?.(contexts.get(rule.id) as RuleContext);

  return { findings, stats };
}
