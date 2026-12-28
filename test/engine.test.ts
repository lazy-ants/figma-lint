import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyConfig } from "../src/config.js";
import { levelOf, lint, parseIgnoreMarkers, resolveOptions } from "../src/engine.js";
import type { Rule } from "../src/rule.js";
import { duplicateComponentNames } from "../src/rules/duplicate-component-names.js";
import { lowContrast } from "../src/rules/low-contrast.js";
import { component, file, frame, page, rect, resetIds, solid, text } from "./helpers.js";

/** A rule that flags every node whose name starts with "bad". */
const badNames: Rule = {
  id: "bad-names",
  severity: "warn",
  summary: "Flags bad names",
  docs: "Test rule.",
  options: { limit: { default: 3, description: "test option" } },
  check(visit, ctx) {
    if (visit.node.name.startsWith("bad")) ctx.report(visit, `bad name (limit ${ctx.options["limit"]})`);
  },
};

const otherRule: Rule = {
  id: "other",
  severity: "error",
  summary: "Flags every rectangle",
  docs: "Test rule.",
  options: {},
  check(visit, ctx) {
    if (visit.node.type === "RECTANGLE") ctx.report(visit, "a rectangle");
  },
};

function doc() {
  resetIds();
  return file([page("P", [frame("bad frame", {}, [rect("bad rect"), text("ok text")]), rect("fine rect")])]);
}

const run = (config = emptyConfig(), rules: Rule[] = [badNames, otherRule], fileKey?: string) =>
  lint(doc(), config, fileKey === undefined ? { rules } : { rules, fileKey });

test("runs every rule on every node and reports in document order", () => {
  const { findings } = run();
  assert.deepEqual(findings.map((f) => `${f.rule}:${f.nodeName}`), ["bad-names:bad frame", "bad-names:bad rect", "other:bad rect", "other:fine rect"]);
});

test("findings carry the rule's default severity", () => {
  const { findings } = run();
  assert.equal(findings.find((f) => f.rule === "bad-names")?.severity, "warn");
  assert.equal(findings.find((f) => f.rule === "other")?.severity, "error");
});

test("the config can change a level", () => {
  const { findings } = run({ ...emptyConfig(), rules: { "bad-names": "error" } });
  assert.equal(findings.find((f) => f.rule === "bad-names")?.severity, "error");
});

test("a rule that is off does not run", () => {
  const { findings, stats } = run({ ...emptyConfig(), rules: { other: "off" } });
  assert.ok(findings.every((f) => f.rule === "bad-names"));
  assert.equal(stats.byRule["other"], undefined);
});

test("options come from the config, with defaults for the rest", () => {
  assert.deepEqual(resolveOptions(badNames, emptyConfig()), { limit: 3 });
  assert.deepEqual(resolveOptions(badNames, { ...emptyConfig(), options: { "bad-names": { limit: 9 } } }), { limit: 9 });
  assert.match(run({ ...emptyConfig(), options: { "bad-names": { limit: 9 } } }).findings[0]?.message ?? "", /limit 9/);
});

test("levelOf prefers the config over the default", () => {
  assert.equal(levelOf(badNames, emptyConfig()), "warn");
  assert.equal(levelOf(badNames, { ...emptyConfig(), rules: { "bad-names": "off" } }), "off");
});

test("stats count nodes, severities and findings per rule", () => {
  const { stats } = run();
  assert.equal(stats.nodes, 6);
  assert.equal(stats.errors, 2);
  assert.equal(stats.warnings, 2);
  assert.deepEqual(stats.byRule, { "bad-names": 2, other: 2 });
});

test("findings carry the path of the node", () => {
  const rectFinding = run().findings.find((f) => f.nodeName === "bad rect");
  assert.deepEqual(rectFinding?.path, ["P", "bad frame", "bad rect"]);
});

test("findings carry a deep link only when the file key is known", () => {
  assert.equal(run().findings[0]?.link, undefined);
  assert.match(run(emptyConfig(), [badNames], "AbCdEf1234567890abcdEF").findings[0]?.link ?? "", /^https:\/\/www\.figma\.com\/design\/AbCdEf1234567890abcdEF\?node-id=1-\d+$/);
});

test("the deep link uses dashes in the node id", () => {
  const link = run(emptyConfig(), [badNames], "AbCdEf1234567890abcdEF").findings[0];
  assert.ok(link?.link?.includes(`node-id=${link.nodeId.replace(":", "-")}`));
});

test("nodes inside hidden layers are skipped unless the rule asks for them", () => {
  resetIds();
  const f = file([page("P", [frame("bad hidden", { visible: false }, [rect("bad inside")])])]);
  assert.equal(lint(f, emptyConfig(), { rules: [badNames] }).findings.length, 0);
  assert.equal(lint(f, emptyConfig(), { rules: [{ ...badNames, includeHidden: true }] }).findings.length, 2);
});

test("a glob in the config ignores a layer and everything inside it", () => {
  const { findings } = run({ ...emptyConfig(), ignore: ["bad frame"] });
  assert.deepEqual(findings.map((f) => f.nodeName), ["fine rect"]);
});

test("an ignore glob only matches the layer name", () => {
  const { findings } = run({ ...emptyConfig(), ignore: ["bad *"] });
  assert.deepEqual(findings.map((f) => f.nodeName), ["fine rect"]);
});

test("a marker in a layer name ignores the named rule for that layer and its children", () => {
  resetIds();
  const f = file([page("P", [frame("bad frame @lint-ignore bad-names", {}, [rect("bad rect")]), rect("bad other")])]);
  const names = lint(f, emptyConfig(), { rules: [badNames, otherRule] }).findings.map((x) => `${x.rule}:${x.nodeName}`);
  assert.deepEqual(names, ["other:bad rect", "bad-names:bad other", "other:bad other"]);
});

test("a marker only ignores the rules it names", () => {
  resetIds();
  const f = file([page("P", [rect("bad rect @lint-ignore other")])]);
  assert.deepEqual(lint(f, emptyConfig(), { rules: [badNames, otherRule] }).findings.map((x) => x.rule), ["bad-names"]);
  const g = file([page("P", [rect("bad rect @lint-ignore something-else")])]);
  assert.deepEqual(lint(g, emptyConfig(), { rules: [badNames, otherRule] }).findings.map((x) => x.rule), ["bad-names", "other"]);
});

test("a marker without a rule id ignores everything", () => {
  resetIds();
  const f = file([page("P", [frame("bad @lint-ignore", {}, [rect("bad rect")])])]);
  assert.equal(lint(f, emptyConfig(), { rules: [badNames, otherRule] }).findings.length, 0);
});

test("the marker all ignores everything", () => {
  resetIds();
  const f = file([page("P", [rect("bad @lint-ignore all")])]);
  assert.equal(lint(f, emptyConfig(), { rules: [badNames, otherRule] }).findings.length, 0);
});

test("a rule's finish hook runs once after the walk and can keep state", () => {
  const counted: Rule = {
    id: "counted",
    severity: "warn",
    summary: "s",
    docs: "d",
    options: {},
    check(visit, ctx) {
      if (visit.node.type === "RECTANGLE") ctx.state(() => ({ n: 0 })).n++;
    },
    finish(ctx) {
      const state = ctx.state(() => ({ n: 0 }));
      const root = ctx.file.document.children?.[0];
      assert.ok(root);
      ctx.report({ node: root, parent: null, depth: 1, index: 0, hidden: false }, `rectangles: ${state.n}`);
    },
  };
  const { findings } = lint(doc(), emptyConfig(), { rules: [counted] });
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.message, "rectangles: 2");
});

const markerCases: [string, { all: boolean; rules: string[] }][] = [
  ["Button", { all: false, rules: [] }],
  ["Button @lint-ignore low-contrast", { all: false, rules: ["low-contrast"] }],
  ["Button @lint-ignore low-contrast, tiny-text", { all: false, rules: ["low-contrast", "tiny-text"] }],
  ["Button @lint-ignore low-contrast,tiny-text", { all: false, rules: ["low-contrast", "tiny-text"] }],
  ["Button @LINT-IGNORE Low-Contrast", { all: false, rules: ["low-contrast"] }],
  ["Button @lint-ignore", { all: true, rules: [] }],
  ["Button @lint-ignore all", { all: true, rules: [] }],
  ["@lint-ignore a @lint-ignore b", { all: false, rules: ["a", "b"] }],
  ["not a marker lint-ignore", { all: false, rules: [] }],
];
for (const [name, expected] of markerCases) {
  test(`parses the marker in ${JSON.stringify(name)}`, () => {
    assert.deepEqual(parseIgnoreMarkers(name), expected);
  });
}

import { stripIgnoreMarkers } from "../src/markers.js";

const stripCases: [string, string][] = [
  ["Button", "Button"],
  ["Button @lint-ignore", "Button"],
  ["Button @lint-ignore low-contrast, tiny-text", "Button"],
  ["@lint-ignore all Button", "Button"],
  ["Icon  @lint-ignore x  Arrow", "Icon Arrow"],
];
for (const [input, expected] of stripCases) {
  test(`strips markers from ${JSON.stringify(input)}`, () => {
    assert.equal(stripIgnoreMarkers(input), expected);
  });
}

/** Ids: page 9:1, "bad outer" 9:2 with "bad inner" 9:3 and its rectangle 9:4, then "bad other" 9:5. */
function scoped(outerName = "bad outer") {
  const inner = frame("bad inner", { id: "9:3" }, [rect("r", { id: "9:4" })]);
  return file([page("P", [frame(outerName, { id: "9:2" }, [inner]), rect("bad other", { id: "9:5" })], { id: "9:1" })]);
}
const idsIn = (nodeId: string, f = scoped()) => lint(f, emptyConfig(), { rules: [badNames, otherRule], nodeId });

test("nodeId limits findings and the layer count to a node and what is inside it", () => {
  const { findings, stats } = idsIn("9:3");
  assert.deepEqual(findings.map((f) => f.nodeId), ["9:3", "9:4"]);
  assert.deepEqual(stats, { nodes: 2, errors: 1, warnings: 1, byRule: { "bad-names": 1, other: 1 } });
  assert.deepEqual(findings[0]?.path, ["P", "bad outer", "bad inner"]);
});

test("nodeId can be a page or a single layer", () => {
  assert.equal(idsIn("9:1").findings.length, 5);
  assert.deepEqual(idsIn("9:5").findings.map((f) => f.nodeId), ["9:5", "9:5"]);
});

test("an ignore marker outside the selected node still applies", () => {
  assert.equal(idsIn("9:3", scoped("outer @lint-ignore bad-names")).stats.warnings, 0);
});

test("a nodeId that is not in the file is an error, not a clean result", () => {
  assert.throws(() => idsIn("9:99"), /no layer with the id 9:99/);
});

test("the selected text is judged on a background outside the selection", () => {
  const label = text("Label", { id: "9:7", fills: [solid("#ffffff")] });
  const f = file([page("P", [frame("Dark", { fills: [solid("#000000")] }, [label])])]);
  assert.equal(lint(f, emptyConfig(), { rules: [lowContrast], nodeId: "9:7" }).findings.length, 0);
});

test("a duplicate name is found when the first component is outside the selection", () => {
  const f = file([page("P", [component("Button", { id: "9:1" }), component("Button", { id: "9:2" })])]);
  assert.equal(lint(f, emptyConfig(), { rules: [duplicateComponentNames], nodeId: "9:2" }).findings.length, 1);
});
