import assert from "node:assert/strict";
import { test } from "node:test";
import { tinyText as rule } from "../src/rules/tiny-text.js";
import { frame, rect, text } from "./helpers.js";
import { run, withOptions } from "./rule-helpers.js";

const size = (px: number | undefined) => text("T", { style: px === undefined ? {} : { fontSize: px } });

for (const px of [1, 8, 10, 11, 11.99]) {
  test(`flags ${px}px`, () => {
    assert.equal(run(rule, [size(px)]).length, 1);
  });
}
for (const px of [12, 12.01, 14, 16, 48, 200]) {
  test(`accepts ${px}px`, () => {
    assert.equal(run(rule, [size(px)]).length, 0);
  });
}

test("the message shows the size and the minimum", () => {
  assert.match(run(rule, [size(9)])[0]?.message ?? "", /is 9px, below the minimum of 12px/);
});

test("minSize can be lowered", () => {
  assert.equal(run(rule, [size(10)], withOptions(rule, { minSize: 10 })).length, 0);
});

test("minSize can be raised", () => {
  assert.equal(run(rule, [size(14)], withOptions(rule, { minSize: 16 })).length, 1);
});

test("text without a font size is not judged", () => {
  assert.equal(run(rule, [size(undefined)]).length, 0);
  const noStyle = text("T");
  delete noStyle.style;
  assert.equal(run(rule, [noStyle]).length, 0);
});

test("ignores a font size that is not a finite number", () => {
  assert.equal(run(rule, [size(Number.NaN)]).length, 0);
});

test("only checks text layers", () => {
  assert.equal(run(rule, [rect("R", { style: { fontSize: 4 } })]).length, 0);
});

test("checks nested text", () => {
  assert.deepEqual(run(rule, [frame("F", {}, [size(8), size(16)])]).length, 1);
});

test("rounds odd sizes in the message", () => {
  assert.match(run(rule, [size(9.123456)])[0]?.message ?? "", /is 9\.12px/);
});
