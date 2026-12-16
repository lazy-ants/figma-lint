import type { LintResult } from "../engine.js";
import type { Finding } from "../types.js";

export interface ReportMeta {
  fileName?: string;
  fileKey?: string;
}

/** Errors first, then warnings. The order inside a group is the document order. */
export function sortFindings(findings: Finding[]): Finding[] {
  const rank = (f: Finding): number => (f.severity === "error" ? 0 : 1);
  return findings
    .map((finding, index) => ({ finding, index }))
    .sort((a, b) => rank(a.finding) - rank(b.finding) || a.index - b.index)
    .map((entry) => entry.finding);
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function summaryLine(result: LintResult): string {
  const { errors, warnings, nodes } = result.stats;
  if (errors + warnings === 0) return `No problems found in ${plural(nodes, "layer")}.`;
  return `${plural(errors, "error")}, ${plural(warnings, "warning")} in ${plural(nodes, "layer")}.`;
}
