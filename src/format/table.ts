import type { LintResult } from "../engine.js";
import { type ReportMeta, sortFindings, summaryLine } from "./shared.js";

/** Plain text for a terminal. No colours, so it is safe to pipe and to paste. */
export function formatTable(result: LintResult, meta: ReportMeta = {}): string {
  const lines: string[] = [];
  if (meta.fileName) lines.push(`${meta.fileName}${meta.fileKey ? ` (${meta.fileKey})` : ""}`, "");
  const findings = sortFindings(result.findings);
  if (findings.length > 0) {
    const levelWidth = Math.max(...findings.map((f) => f.severity.length));
    const ruleWidth = Math.max(...findings.map((f) => f.rule.length));
    for (const f of findings) {
      lines.push(`${f.severity.padEnd(levelWidth)}  ${f.rule.padEnd(ruleWidth)}  ${f.path.join(" / ")}`);
      lines.push(`${" ".repeat(levelWidth + 2 + ruleWidth + 2)}${f.message}`);
      if (f.link) lines.push(`${" ".repeat(levelWidth + 2 + ruleWidth + 2)}${f.link}`);
    }
    lines.push("");
  }
  lines.push(summaryLine(result));
  return `${lines.join("\n")}\n`;
}
