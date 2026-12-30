import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultLayerNames as rule } from "../src/rules/default-layer-names.js";
import { component, ellipse, frame, group, node, rect, text } from "./helpers.js";
import { run } from "./rule-helpers.js";

const flagged: [string, string][] = [
  ["FRAME", "Frame 1"],
  ["FRAME", "Frame 12"],
  ["FRAME", "Frame"],
  ["SECTION", "Section 3"],
  ["GROUP", "Group 5"],
  ["RECTANGLE", "Rectangle 99"],
  ["ELLIPSE", "Ellipse 2"],
  ["LINE", "Line 1"],
  ["VECTOR", "Vector 7"],
  ["REGULAR_POLYGON", "Polygon 1"],
  ["STAR", "Star 4"],
  ["COMPONENT", "Component 1"],
  ["BOOLEAN_OPERATION", "Union"],
  ["BOOLEAN_OPERATION", "Subtract 2"],
  ["BOOLEAN_OPERATION", "Intersect 1"],
  ["BOOLEAN_OPERATION", "Exclude 3"],
];
for (const [type, name] of flagged) {
  test(`flags a ${type} named ${JSON.stringify(name)}`, () => {
    assert.equal(run(rule, [node(type, name)]).length, 1);
  });
}

const fine: [string, string][] = [
  ["FRAME", "Card"],
  ["FRAME", "Frame header"],
  ["FRAME", "Frame 1 copy"],
  ["FRAME", "My Frame 1"],
  ["FRAME", "frame 1"],
  ["FRAME", "Frame  1"],
  ["FRAME", "Frame 1.2"],
  ["GROUP", "Frame 1"],
  ["RECTANGLE", "Frame 1"],
  ["RECTANGLE", "Group 1"],
  ["TEXT", "Text 1"],
  ["TEXT", "Frame 1"],
  ["INSTANCE", "Frame 1"],
  ["COMPONENT", "Frame 1"],
  ["BOOLEAN_OPERATION", "Rectangle 1"],
  ["FRAME", ""],
];
for (const [type, name] of fine) {
  test(`does not flag a ${type} named ${JSON.stringify(name)}`, () => {
    assert.equal(run(rule, [node(type, name)]).length, 0);
  });
}

test("ignores surrounding whitespace in the name", () => {
  assert.equal(run(rule, [frame(" Frame 2 ")]).length, 1);
});

test("reports the layer's own name and node id in the finding", () => {
  const [finding] = run(rule, [frame("Frame 8", { id: "7:7" })]);
  assert.equal(finding?.nodeId, "7:7");
  assert.equal(finding?.nodeName, "Frame 8");
  assert.match(finding?.message ?? "", /"Frame 8" still has its default name/);
});

test("says Component for components", () => {
  assert.match(run(rule, [component("Component 4")])[0]?.message ?? "", /^Component "Component 4"/);
});

test("finds default names deep in the tree", () => {
  const findings = run(rule, [frame("Page layout", {}, [group("Body", {}, [rect("Rectangle 2"), ellipse("Logo"), text("Hello")])])]);
  assert.deepEqual(findings.map((f) => f.path.join(" / ")), ["Page / Page layout / Body / Rectangle 2"]);
});

test("is a warning by default", () => {
  assert.equal(run(rule, [frame("Frame 1")])[0]?.severity, "warn");
});
