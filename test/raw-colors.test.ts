import assert from "node:assert/strict";
import { test } from "node:test";
import { rawColors as rule } from "../src/rules/raw-colors.js";
import { frame, node, rect, solid, text } from "./helpers.js";
import { run } from "./rule-helpers.js";

const alias = { type: "VARIABLE_ALIAS" as const, id: "VariableID:1:1" };

test("flags a solid fill with no style", () => {
  const [f] = run(rule, [rect("Bg", { fills: [solid("#ff0000")] })]);
  assert.match(f?.message ?? "", /hard-coded fill colour/);
});

test("flags a solid stroke with no style", () => {
  assert.match(run(rule, [rect("Bg", { strokes: [solid("#000000")] })])[0]?.message ?? "", /hard-coded stroke colour/);
});

test("reports fill and stroke in one finding", () => {
  const findings = run(rule, [rect("Bg", { fills: [solid("#ff0000")], strokes: [solid("#000000")] })]);
  assert.equal(findings.length, 1);
  assert.match(findings[0]?.message ?? "", /fill and stroke/);
});

test("a fill style covers the fill", () => {
  assert.equal(run(rule, [rect("Bg", { fills: [solid("#ff0000")], styles: { fill: "S:1" } })]).length, 0);
});

test("the plural style key also counts", () => {
  assert.equal(run(rule, [rect("Bg", { fills: [solid("#ff0000")], styles: { fills: "S:1" } })]).length, 0);
});

test("a fill style does not cover the stroke", () => {
  const findings = run(rule, [rect("Bg", { fills: [solid("#ff0000")], strokes: [solid("#000")], styles: { fill: "S:1" } })]);
  assert.match(findings[0]?.message ?? "", /hard-coded stroke colour/);
});

test("a stroke style covers the stroke", () => {
  assert.equal(run(rule, [rect("Bg", { strokes: [solid("#000000")], styles: { stroke: "S:2" } })]).length, 0);
});

test("a colour variable on the paint counts", () => {
  assert.equal(run(rule, [rect("Bg", { fills: [solid("#ff0000", { boundVariables: { color: alias } })] })]).length, 0);
});

test("one unbound paint among bound ones is still flagged", () => {
  const fills = [solid("#ff0000", { boundVariables: { color: alias } }), solid("#00ff00")];
  assert.equal(run(rule, [rect("Bg", { fills })]).length, 1);
});

test("hidden paints are ignored", () => {
  assert.equal(run(rule, [rect("Bg", { fills: [solid("#ff0000", { visible: false })] })]).length, 0);
});

test("gradients and images are ignored", () => {
  const fills = [{ type: "GRADIENT_LINEAR" }, { type: "IMAGE" }];
  assert.equal(run(rule, [rect("Bg", { fills })]).length, 0);
});

test("a layer with no fills is fine", () => {
  assert.equal(run(rule, [rect("Bg"), rect("Bg2", { fills: [] })]).length, 0);
});

test("checks text colours too", () => {
  assert.equal(run(rule, [text("Hello")]).length, 1);
});

test("an empty style id does not count as a style", () => {
  assert.equal(run(rule, [rect("Bg", { fills: [solid("#ff0000")], styles: { fill: "" } })]).length, 1);
});

test("does not flag pages or the document", () => {
  assert.equal(run(rule, [node("CANVAS", "Inner", { fills: [solid("#fff")] })]).length, 0);
});

test("checks nested layers", () => {
  const tree = frame("Card", {}, [frame("Inner", {}, [rect("Dot", { fills: [solid("#123456")] })])]);
  assert.deepEqual(run(rule, [tree]).map((f) => f.nodeName), ["Dot"]);
});

test("the shapes inside a boolean group are not checked, the group is", () => {
  const part = rect("Part", { fills: [solid("#cccccc")], strokes: [solid("#000000")] });
  const inner = node("BOOLEAN_OPERATION", "Inner", { fills: [solid("#cccccc")] }, [part]);
  const glyph = node("BOOLEAN_OPERATION", "Glyph", { fills: [solid("#000000")] }, [inner]);
  assert.deepEqual(run(rule, [frame("Icon", {}, [glyph, rect("Next", { fills: [solid("#123456")] })])]).map((f) => f.nodeName), ["Glyph", "Next"]);
});

test("the outline Figma draws around a component set is not checked", () => {
  const outline = { strokes: [solid("#9747ff")] };
  assert.equal(run(rule, [node("COMPONENT_SET", "Button", outline, [])]).length, 0);
  assert.equal(run(rule, [node("COMPONENT", "Button", outline, [])]).length, 1);
});

test("the fill of a component set and the variants inside it are still checked", () => {
  const set = node("COMPONENT_SET", "Button", { fills: [solid("#ffffff")] }, [node("COMPONENT", "State=Hover", { strokes: [solid("#000000")] }, [])]);
  assert.deepEqual(run(rule, [set]).map((f) => f.nodeName), ["Button", "State=Hover"]);
});
