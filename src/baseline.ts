import type { LintResult } from "./engine.js";
import { LintError } from "./errors.js";
import type { Finding } from "./types.js";

/**
 * A baseline records the findings a file already has, so a check can fail only on new ones.
 * A finding is identified by its rule and node id, which survive renaming and moving a layer.
 */
export interface Baseline {
  version: 1;
  findings: { rule: string; nodeId: string }[];
}

const keyOf = (finding: { rule: string; nodeId: string }) => JSON.stringify([finding.rule, finding.nodeId]);

export function createBaseline(findings: readonly Finding[]): Baseline {
  const unique = new Map(findings.map((f) => [keyOf(f), { rule: f.rule, nodeId: f.nodeId }]));
  // Sorted by key, so that the file only changes in version control when the findings do.
  return { version: 1, findings: [...unique.keys()].sort().map((key) => unique.get(key) as Baseline["findings"][number]) };
}

export function parseBaseline(text: string, source: string): Baseline {
  const invalid = () => new LintError("invalid_input", `${source} is not a figma-lint baseline. Create one with --write-baseline.`);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw invalid();
  }
  const baseline = value as Partial<Baseline> | null;
  if (baseline?.version !== 1 || !Array.isArray(baseline.findings)) throw invalid();
  if (!baseline.findings.every((f) => typeof f?.rule === "string" && typeof f.nodeId === "string")) throw invalid();
  return baseline as Baseline;
}

/** Removes the findings listed in the baseline and recounts the statistics. */
export function applyBaseline(result: LintResult, baseline: Baseline): { result: LintResult; suppressed: number } {
  const known = new Set(baseline.findings.map(keyOf));
  const findings = result.findings.filter((f) => !known.has(keyOf(f)));
  const stats: LintResult["stats"] = { nodes: result.stats.nodes, errors: 0, warnings: 0, byRule: {} };
  for (const finding of findings) {
    if (finding.severity === "error") stats.errors++;
    else stats.warnings++;
    stats.byRule[finding.rule] = (stats.byRule[finding.rule] ?? 0) + 1;
  }
  return { result: { findings, stats }, suppressed: result.findings.length - findings.length };
}
