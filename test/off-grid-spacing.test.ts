import assert from "node:assert/strict";
import { test } from "node:test";
import { offGridSpacing as rule } from "../src/rules/off-grid-spacing.js";
import { frame } from "./helpers.js";
import { run, withOptions } from "./rule-helpers.js";

const auto = (props: Record<string, unknown>) => frame("Box", { layoutMode: "VERTICAL", ...props } as never);

for (const prop of ["itemSpacing", "counterAxisSpacing", "paddingLeft", "paddingRight", "paddingTop", "paddingBottom"]) {
  test(`flags an off-grid ${prop}`, () => {
    const findings = run(rule, [auto({ [prop]: 13 })]);
    assert.equal(findings.length, 1);
    assert.match(findings[0]?.message ?? "", new RegExp(`${prop} 13`));
  });
}

for (const value of [0, 4, 8, 12, 16, 20, 24, 32, 40, 64, 100, 128]) {
  test(`accepts ${value} on the 4px grid`, () => {
    assert.equal(run(rule, [auto({ itemSpacing: value, paddingLeft: value })]).length, 0);
  });
}

for (const value of [1, 2, 3, 5, 6, 7, 10, 15, 18, 22, 30, 4.5, 0.5]) {
  test(`flags ${value} as off the 4px grid`, () => {
    assert.equal(run(rule, [auto({ itemSpacing: value })]).length, 1);
  });
}

for (const prop of ["gridRowGap", "gridColumnGap"]) {
  test(`checks ${prop} of a grid layout`, () => {
    assert.match(run(rule, [auto({ layoutMode: "GRID", [prop]: 13 })])[0]?.message ?? "", new RegExp(`${prop} 13`));
    assert.equal(run(rule, [auto({ layoutMode: "GRID", [prop]: 16 })]).length, 0);
  });
}

test("one finding lists every offending property", () => {
  const findings = run(rule, [auto({ itemSpacing: 5, paddingLeft: 7, paddingTop: 8 })]);
  assert.equal(findings.length, 1);
  assert.match(findings[0]?.message ?? "", /itemSpacing 5, paddingLeft 7\./);
});

test("the base can be changed", () => {
  const config = withOptions(rule, { base: 8 });
  assert.equal(run(rule, [auto({ itemSpacing: 12 })], config).length, 1);
  assert.equal(run(rule, [auto({ itemSpacing: 16 })], config).length, 0);
});

test("a base of 1 accepts every whole number", () => {
  assert.equal(run(rule, [auto({ itemSpacing: 13 })], withOptions(rule, { base: 1 })).length, 0);
});

test("tolerates floating point noise from Figma", () => {
  assert.equal(run(rule, [auto({ itemSpacing: 16.0000001, paddingTop: 7.9999999 })]).length, 0);
});

test("rounds the reported value", () => {
  assert.match(run(rule, [auto({ itemSpacing: 13.456789 })])[0]?.message ?? "", /itemSpacing 13\.46/);
});

test("skips frames without auto layout", () => {
  assert.equal(run(rule, [frame("Box", { itemSpacing: 13, paddingLeft: 7 })]).length, 0);
  assert.equal(run(rule, [frame("Box", { layoutMode: "NONE", itemSpacing: 13 })]).length, 0);
});

test("skips a gap that Space between computes", () => {
  assert.equal(run(rule, [auto({ itemSpacing: 13, primaryAxisAlignItems: "SPACE_BETWEEN" })]).length, 0);
});

test("still checks padding when the gap is Space between", () => {
  assert.equal(run(rule, [auto({ itemSpacing: 13, paddingLeft: 7, primaryAxisAlignItems: "SPACE_BETWEEN" })]).length, 1);
});

test("skips properties bound to a variable", () => {
  const bound = auto({ itemSpacing: 13, boundVariables: { itemSpacing: { type: "VARIABLE_ALIAS", id: "VariableID:1:2" } } });
  assert.equal(run(rule, [bound]).length, 0);
});

test("a bound property does not hide an unbound one", () => {
  const mixed = auto({ itemSpacing: 13, paddingTop: 7, boundVariables: { itemSpacing: { type: "VARIABLE_ALIAS", id: "VariableID:1:2" } } });
  assert.match(run(rule, [mixed])[0]?.message ?? "", /paddingTop 7\./);
});

test("ignores missing and non-numeric values", () => {
  assert.equal(run(rule, [auto({ itemSpacing: undefined, paddingLeft: "x", paddingTop: Number.NaN })]).length, 0);
});

test("checks nested frames", () => {
  const tree = auto({ itemSpacing: 8 });
  tree.children = [auto({ itemSpacing: 9 })];
  assert.equal(run(rule, [tree]).length, 1);
});
