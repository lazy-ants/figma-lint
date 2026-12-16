import assert from "node:assert/strict";
import { test } from "node:test";
import type { LintResult } from "../src/engine.js";
import { formatJson } from "../src/format/json.js";
import { escapeMarkdown, formatMarkdown } from "../src/format/markdown.js";
import { plural, sortFindings, summaryLine } from "../src/format/shared.js";
import { formatTable } from "../src/format/table.js";
import type { Finding } from "../src/types.js";

const KEY = "AbCdEf1234567890abcdEF";

function finding(over: Partial<Finding> = {}): Finding {
  return {
    rule: "tiny-text",
    severity: "warn",
    message: 'Text "Hi" is 8px, below the minimum of 12px.',
    nodeId: "1:2",
    nodeName: "Hi",
    nodeType: "TEXT",
    path: ["Home", "Card", "Hi"],
    link: `https://www.figma.com/design/${KEY}?node-id=1-2`,
    ...over,
  };
}

function result(findings: Finding[], nodes = 10): LintResult {
  const errors = findings.filter((f) => f.severity === "error").length;
  const byRule: Record<string, number> = {};
  for (const f of findings) byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
  return { findings, stats: { nodes, errors, warnings: findings.length - errors, byRule } };
}

const mixed = () => result([finding({ rule: "a-warn" }), finding({ rule: "b-error", severity: "error", nodeId: "1:3" }), finding({ rule: "c-warn" })]);

test("plural handles one and many", () => {
  assert.equal(plural(1, "error"), "1 error");
  assert.equal(plural(0, "error"), "0 errors");
  assert.equal(plural(2, "layer"), "2 layers");
});

test("summaryLine reports a clean file", () => {
  assert.equal(summaryLine(result([], 1)), "No problems found in 1 layer.");
});

test("summaryLine counts errors and warnings", () => {
  assert.equal(summaryLine(mixed()), "1 error, 2 warnings in 10 layers.");
});

test("sortFindings puts errors first and keeps document order inside a group", () => {
  const sorted = sortFindings(mixed().findings).map((f) => f.rule);
  assert.deepEqual(sorted, ["b-error", "a-warn", "c-warn"]);
});

test("sortFindings does not change its input", () => {
  const input = mixed().findings;
  sortFindings(input);
  assert.deepEqual(input.map((f) => f.rule), ["a-warn", "b-error", "c-warn"]);
});

test("table: clean file prints only the summary", () => {
  assert.equal(formatTable(result([], 3)), "No problems found in 3 layers.\n");
});

test("table: prints file name, key, level, rule, path, message and link", () => {
  const out = formatTable(result([finding()]), { fileName: "Design system", fileKey: KEY });
  assert.match(out, /^Design system \(AbCdEf1234567890abcdEF\)\n\n/);
  assert.match(out, /warn {2}tiny-text {2}Home \/ Card \/ Hi\n/);
  assert.match(out, /Text "Hi" is 8px/);
  assert.match(out, /https:\/\/www\.figma\.com\/design\/AbCdEf1234567890abcdEF\?node-id=1-2/);
  assert.match(out, /1 warning/);
});

test("table: aligns the columns", () => {
  const out = formatTable(mixed());
  const lines = out.split("\n").filter((l) => /^(warn|error)/.test(l));
  assert.equal(lines.length, 3);
  assert.equal(new Set(lines.map((l) => l.indexOf("Home"))).size, 1);
});

test("table: omits the link line when there is no link", () => {
  assert.doesNotMatch(formatTable(result([finding({ link: undefined as never })])), /figma\.com/);
});

test("table: errors come before warnings", () => {
  const out = formatTable(mixed());
  assert.ok(out.indexOf("b-error") < out.indexOf("a-warn"));
});

test("table: contains no ANSI escape codes", () => {
  assert.doesNotMatch(formatTable(mixed()), /\u001b/);
});

test("json: is valid JSON with file, summary and findings", () => {
  const parsed = JSON.parse(formatJson(mixed(), { fileName: "F", fileKey: KEY }));
  assert.deepEqual(parsed.file, { name: "F", key: KEY });
  assert.deepEqual(parsed.summary, { nodes: 10, errors: 1, warnings: 2, byRule: { "a-warn": 1, "b-error": 1, "c-warn": 1 } });
  assert.equal(parsed.findings.length, 3);
  assert.equal(parsed.findings[0].rule, "b-error");
});

test("json: unknown file name and key are null", () => {
  assert.deepEqual(JSON.parse(formatJson(result([]))).file, { name: null, key: null });
});

test("json: every finding keeps all its fields", () => {
  const [f] = JSON.parse(formatJson(result([finding()]))).findings;
  assert.deepEqual(Object.keys(f).sort(), ["link", "message", "nodeId", "nodeName", "nodeType", "path", "rule", "severity"]);
});

test("markdown: has a heading, a summary and a table", () => {
  const out = formatMarkdown(mixed(), { fileName: "Design system" });
  assert.match(out, /^## Figma lint: Design system\n\n1 error, 2 warnings in 10 layers\.\n\n\| Level \| Rule \| Layer \| Problem \|\n\| --- \| --- \| --- \| --- \|\n/);
});

test("markdown: links the layer to Figma", () => {
  assert.match(formatMarkdown(result([finding()])), /\[Home \/ Card \/ Hi\]\(https:\/\/www\.figma\.com\/design\/AbCdEf1234567890abcdEF\?node-id=1-2\)/);
});

test("markdown: a clean file has no table", () => {
  const out = formatMarkdown(result([], 2));
  assert.doesNotMatch(out, /\|/);
  assert.match(out, /No problems found in 2 layers\./);
});

test("markdown: pipes, newlines and markup in layer names cannot break the table", () => {
  const out = formatMarkdown(result([finding({ path: ["P", "a|b\nc", "<img src=x>", "`x`", "[l](u)"], message: "m|n" })]));
  const row = out.split("\n").find((l) => l.startsWith("| warn")) as string;
  assert.equal(row.split(/(?<!\\)\|/).length, 6);
  assert.doesNotMatch(row, /(?<!\\)</);
  assert.ok(!row.includes("\n"));
});

test("escapeMarkdown escapes the special characters", () => {
  assert.equal(escapeMarkdown("a|b"), "a\\|b");
  assert.equal(escapeMarkdown("*_`"), "\\*\\_\\`");
  assert.equal(escapeMarkdown("<b>"), "\\<b\\>");
  assert.equal(escapeMarkdown("[x](y)"), "\\[x\\](y)");
  assert.equal(escapeMarkdown("a\r\nb"), "a b");
  assert.equal(escapeMarkdown("plain"), "plain");
});
