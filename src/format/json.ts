import type { LintResult } from "../engine.js";
import { type ReportMeta, sortFindings } from "./shared.js";

export function formatJson(result: LintResult, meta: ReportMeta = {}): string {
  const report = {
    file: { name: meta.fileName ?? null, key: meta.fileKey ?? null },
    summary: { nodes: result.stats.nodes, errors: result.stats.errors, warnings: result.stats.warnings, byRule: result.stats.byRule },
    findings: sortFindings(result.findings),
  };
  return `${JSON.stringify(report, null, 2)}\n`;
}
