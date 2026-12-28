import { type LintConfig, emptyConfig } from "./config.js";
import { parseIgnoreMarkers } from "./markers.js";
import { compileGlob, matchesAny } from "./glob.js";
import { LintError } from "./errors.js";
import { deepLink } from "./link.js";
import type { Rule, RuleContext } from "./rule.js";
import { allRules } from "./rules/index.js";
import { type Visit, pathOf, walk } from "./traverse.js";
import type { Finding, FigmaFile, RuleLevel, Severity } from "./types.js";

export interface LintOptions {
  /** When set, findings carry a deep link into Figma. */
  fileKey?: string;
  /**
   * Report only on the node with this id (API form, 1:2) and what is inside it. The rest of the file is still read,
   * so backgrounds, ignore markers and duplicate names from outside keep counting.
   */
  nodeId?: string;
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

export { parseIgnoreMarkers };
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
  /** Every visit in scope; not used when the whole file is linted. */
  const selected = new WeakSet<Visit>();
  const inScope = (visit: Visit): boolean => options.nodeId === undefined || selected.has(visit);
  let found = options.nodeId === undefined;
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
        if (!inScope(visit) || isIgnored(visit, rule.id)) return;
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
    if (options.nodeId !== undefined && (visit.node.id === options.nodeId || (visit.parent && selected.has(visit.parent)))) {
      selected.add(visit);
      found = true;
    }
    if (inScope(visit)) stats.nodes++;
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
  if (!found) throw new LintError("invalid_input", `The file has no layer with the id ${options.nodeId}.`);
  for (const rule of rules) rule.finish?.(contexts.get(rule.id) as RuleContext);

  return { findings, stats };
}
