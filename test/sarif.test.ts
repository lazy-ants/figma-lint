import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyConfig } from "../src/config.js";
import { lint } from "../src/engine.js";
import { formatSarif } from "../src/format/sarif.js";
import { allRules } from "../src/rules/index.js";
import { file, frame, page, rect, resetIds, solid, text } from "./helpers.js";

function sample() {
  resetIds();
  const f = file([page("Home", [frame("Frame 1", {}, [text("Tiny", { style: { fontSize: 8 }, fills: [solid("#cccccc")] }), rect("R")])])]);
  return lint(f, emptyConfig(), { fileKey: "AbCdEf1234567890abcdEF" });
}

const parse = (meta = {}) => JSON.parse(formatSarif(sample(), meta, "1.2.3"));

test("declares SARIF 2.1.0 and the schema", () => {
  const sarif = parse();
  assert.equal(sarif.version, "2.1.0");
  assert.match(sarif.$schema, /sarif-2\.1\.0/);
});

test("names the tool and its version", () => {
  const driver = parse().runs[0].tool.driver;
  assert.equal(driver.name, "figma-lint");
  assert.equal(driver.version, "1.2.3");
});

test("lists every built-in rule with its description and default level", () => {
  const rules = parse().runs[0].tool.driver.rules;
  assert.equal(rules.length, allRules.length);
  for (const [i, rule] of allRules.entries()) {
    assert.equal(rules[i].id, rule.id);
    assert.equal(rules[i].shortDescription.text, rule.summary);
    assert.equal(rules[i].defaultConfiguration.level, rule.severity === "warn" ? "warning" : "error");
  }
});

test("every result points at a declared rule by index", () => {
  const run = parse().runs[0];
  assert.ok(run.results.length > 0);
  for (const result of run.results) {
    assert.equal(run.tool.driver.rules[result.ruleIndex].id, result.ruleId);
  }
});

test("maps warn to warning and error to error", () => {
  const levels = new Map(parse().runs[0].results.map((r: { ruleId: string; level: string }) => [r.ruleId, r.level]));
  assert.equal(levels.get("tiny-text"), "warning");
  assert.equal(levels.get("low-contrast"), "error");
});

test("results are ordered errors first", () => {
  const levels: string[] = parse().runs[0].results.map((r: { level: string }) => r.level);
  assert.equal(levels.indexOf("warning") > levels.lastIndexOf("error"), true);
});

test("a result carries the layer path as a logical location and the deep link", () => {
  const result = parse().runs[0].results.find((r: { ruleId: string }) => r.ruleId === "tiny-text");
  assert.equal(result.locations[0].logicalLocations[0].fullyQualifiedName, "Home / Frame 1 / Tiny");
  assert.equal(result.locations[0].logicalLocations[0].kind, "text");
  assert.match(result.properties.figmaLink, /^https:\/\/www\.figma\.com\/design\/AbCdEf1234567890abcdEF\?node-id=/);
  assert.match(result.properties.nodeId, /^1:\d+$/);
});

test("file name and key go into the run properties when known", () => {
  assert.deepEqual(parse({ fileName: "F", fileKey: "k" }).runs[0].properties, { fileName: "F", fileKey: "k" });
  assert.equal(parse().runs[0].properties, undefined);
});

test("an empty result has an empty results array", () => {
  const empty = JSON.parse(formatSarif({ findings: [], stats: { nodes: 0, errors: 0, warnings: 0, byRule: {} } }));
  assert.deepEqual(empty.runs[0].results, []);
});
