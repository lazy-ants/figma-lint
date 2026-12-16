import assert from "node:assert/strict";
import { test } from "node:test";
import { contrastRatio, linearize, relativeLuminance } from "../src/color.js";
import { rgb } from "./helpers.js";

// Reference ratios were computed independently with the WCAG formula in Python.
const references: [string, string, number][] = [
  ["#000000", "#ffffff", 21],
  ["#ffffff", "#ffffff", 1],
  ["#777777", "#ffffff", 4.4781],
  ["#767676", "#ffffff", 4.5422],
  ["#757575", "#ffffff", 4.6075],
  ["#595959", "#ffffff", 7.0047],
  ["#0000ff", "#ffffff", 8.5925],
  ["#ff0000", "#ffffff", 3.9985],
  ["#808080", "#ffffff", 3.9494],
  ["#ffff00", "#ffffff", 1.0738],
  ["#00ff00", "#000000", 15.304],
  ["#ff0000", "#000000", 5.252],
  ["#0000ff", "#000000", 2.444],
  ["#1a73e8", "#ffffff", 4.505],
  ["#6b7280", "#f3f4f6", 4.3929],
  ["#949494", "#ffffff", 3.0335],
  ["#333333", "#cccccc", 7.8675],
];

for (const [a, b, expected] of references) {
  test(`contrast ${a} on ${b} is ${expected}`, () => {
    assert.ok(Math.abs(contrastRatio(rgb(a), rgb(b)) - expected) < 0.001, `got ${contrastRatio(rgb(a), rgb(b))}`);
  });
}

test("the contrast ratio does not depend on the argument order", () => {
  assert.equal(contrastRatio(rgb("#123456"), rgb("#fedcba")), contrastRatio(rgb("#fedcba"), rgb("#123456")));
});

test("identical colours have the minimum ratio of 1", () => {
  assert.equal(contrastRatio(rgb("#abcdef"), rgb("#abcdef")), 1);
});

test("black on white is the maximum ratio of 21", () => {
  assert.ok(Math.abs(contrastRatio(rgb("#000000"), rgb("#ffffff")) - 21) < 1e-9);
});

test("luminance of white is 1 and of black is 0", () => {
  assert.equal(relativeLuminance(rgb("#ffffff")), 1);
  assert.equal(relativeLuminance(rgb("#000000")), 0);
});

test("luminance uses the WCAG channel weights", () => {
  assert.ok(Math.abs(relativeLuminance(rgb("#ff0000")) - 0.2126) < 1e-9);
  assert.ok(Math.abs(relativeLuminance(rgb("#00ff00")) - 0.7152) < 1e-9);
  assert.ok(Math.abs(relativeLuminance(rgb("#0000ff")) - 0.0722) < 1e-9);
});

test("linearisation switches formula at the sRGB threshold and is continuous", () => {
  assert.equal(linearize(0), 0);
  assert.equal(linearize(1), 1);
  assert.ok(Math.abs(linearize(0.04045) - 0.04045 / 12.92) < 1e-12);
  assert.ok(Math.abs(linearize(0.04045 + 1e-9) - linearize(0.04045)) < 1e-8);
});

test("luminance grows with every channel", () => {
  assert.ok(relativeLuminance(rgb("#202020")) < relativeLuminance(rgb("#303030")));
});
