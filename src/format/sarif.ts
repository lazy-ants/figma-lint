import type { LintResult } from "../engine.js";
import type { Rule } from "../rule.js";
import { allRules } from "../rules/index.js";
import { type ReportMeta, sortFindings } from "./shared.js";

const LEVEL = { error: "error", warn: "warning" } as const;

/**
 * SARIF 2.1.0, for code scanning dashboards and other tools that read it.
 * A Figma layer is not a file position, so each result carries a logical location (the layer path)
 * and the deep link in its properties.
 */
export function formatSarif(result: LintResult, meta: ReportMeta = {}, version = "0.0.0", rules: Rule[] = allRules): string {
  const ids = rules.map((rule) => rule.id);
  const sarif = {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "figma-lint",
            version,
            informationUri: "https://github.com/lazy-ants/figma-lint",
            rules: rules.map((rule) => ({
              id: rule.id,
              shortDescription: { text: rule.summary },
              fullDescription: { text: rule.docs },
              defaultConfiguration: { level: LEVEL[rule.severity] },
            })),
          },
        },
        ...(meta.fileName || meta.fileKey ? { properties: { fileName: meta.fileName ?? null, fileKey: meta.fileKey ?? null } } : {}),
        results: sortFindings(result.findings).map((f) => ({
          ruleId: f.rule,
          ruleIndex: ids.indexOf(f.rule),
          level: LEVEL[f.severity],
          message: { text: f.message },
          locations: [{ logicalLocations: [{ name: f.nodeName, fullyQualifiedName: f.path.join(" / "), kind: f.nodeType.toLowerCase() }] }],
          properties: { nodeId: f.nodeId, ...(f.link ? { figmaLink: f.link } : {}) },
        })),
      },
    ],
  };
  return `${JSON.stringify(sarif, null, 2)}\n`;
}
