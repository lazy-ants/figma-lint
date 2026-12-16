import type { LintResult } from "../engine.js";
import { type ReportMeta, sortFindings, summaryLine } from "./shared.js";

/** Escapes text so that a layer name cannot change the markup around it. */
export function escapeMarkdown(text: string): string {
  return text.replace(/\r?\n/g, " ").replace(/[\\`*_[\]<>|#]/g, (c) => `\\${c}`);
}

/** A report that reads well in a pull request comment, an issue or a chat message. */
export function formatMarkdown(result: LintResult, meta: ReportMeta = {}): string {
  const lines: string[] = [`## Figma lint${meta.fileName ? `: ${escapeMarkdown(meta.fileName)}` : ""}`, "", summaryLine(result), ""];
  const findings = sortFindings(result.findings);
  if (findings.length > 0) {
    lines.push("| Level | Rule | Layer | Problem |", "| --- | --- | --- | --- |");
    for (const f of findings) {
      const layer = escapeMarkdown(f.path.join(" / "));
      const where = f.link ? `[${layer}](${f.link})` : layer;
      lines.push(`| ${f.severity} | \`${f.rule}\` | ${where} | ${escapeMarkdown(f.message)} |`);
    }
    lines.push("");
  }
  return `${lines.join("\n")}`;
}
