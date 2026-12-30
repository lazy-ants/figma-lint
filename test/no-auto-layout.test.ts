import assert from "node:assert/strict";
import { test } from "node:test";
import { noAutoLayout as rule } from "../src/rules/no-auto-layout.js";
import { component, frame, group, node, rect, text } from "./helpers.js";
import { run, withOptions } from "./rule-helpers.js";

const two = () => [text("A"), text("B")];

test("flags a frame with two children and no layout mode", () => {
  assert.equal(run(rule, [frame("Card", {}, two())]).length, 1);
});

test("flags a frame whose layout mode is NONE", () => {
  assert.equal(run(rule, [frame("Card", { layoutMode: "NONE" }, two())]).length, 1);
});

for (const mode of ["HORIZONTAL", "VERTICAL", "GRID"]) {
  test(`does not flag layout mode ${mode}`, () => {
    assert.equal(run(rule, [frame("Card", { layoutMode: mode }, two())]).length, 0);
  });
}

test("does not flag a frame with one child by default", () => {
  assert.equal(run(rule, [frame("Wrapper", {}, [text("A")])]).length, 0);
});

test("does not flag an empty frame", () => {
  assert.equal(run(rule, [frame("Empty")]).length, 0);
});

test("minChildren can be raised", () => {
  const config = withOptions(rule, { minChildren: 3 });
  assert.equal(run(rule, [frame("Card", {}, two())], config).length, 0);
  assert.equal(run(rule, [frame("Card", {}, [...two(), text("C")])], config).length, 1);
});

test("minChildren can be lowered to 1", () => {
  assert.equal(run(rule, [frame("Wrapper", {}, [text("A")])], withOptions(rule, { minChildren: 1 })).length, 1);
});

test("hidden children are not counted", () => {
  assert.equal(run(rule, [frame("Card", {}, [text("A"), text("B", { visible: false })])]).length, 0);
});

test("a frame that only holds shapes is an icon and is skipped", () => {
  const icon = frame("Icon", {}, [node("VECTOR", "v1"), node("VECTOR", "v2"), node("BOOLEAN_OPERATION", "b"), rect("r"), node("ELLIPSE", "e"), node("LINE", "l"), node("STAR", "s"), node("REGULAR_POLYGON", "p")]);
  assert.equal(run(rule, [icon]).length, 0);
});

test("a frame with shapes and one text is not an icon", () => {
  assert.equal(run(rule, [frame("Badge", {}, [rect("bg"), text("New")])]).length, 1);
});

test("a frame with a nested frame next to a shape is checked", () => {
  assert.equal(run(rule, [frame("Row", {}, [rect("bg"), frame("Inner")])]).length, 1);
});

test("flags a component without auto layout", () => {
  const [finding] = run(rule, [component("Button", {}, two())]);
  assert.match(finding?.message ?? "", /^Component "Button"/);
});

test("does not check groups, instances or component sets", () => {
  assert.equal(run(rule, [group("G", {}, two()), node("INSTANCE", "I", {}, two()), node("COMPONENT_SET", "S", {}, two())]).length, 0);
});

test("checks nested frames independently", () => {
  const tree = frame("Outer", { layoutMode: "VERTICAL" }, [frame("Inner", {}, two()), text("T")]);
  assert.deepEqual(run(rule, [tree]).map((f) => f.nodeName), ["Inner"]);
});

test("the message counts the visible children", () => {
  assert.match(run(rule, [frame("Card", {}, [...two(), text("C")])])[0]?.message ?? "", /places 3 children/);
});
