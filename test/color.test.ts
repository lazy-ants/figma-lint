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

import { blend, parseHex, toHex } from "../src/color.js";

test("blending at opacity 0 gives the background and at 1 gives the foreground", () => {
  assert.deepEqual(blend(rgb("#ff0000"), 0, rgb("#0000ff")), { r: 0, g: 0, b: 1 });
  assert.deepEqual(blend(rgb("#ff0000"), 1, rgb("#0000ff")), { r: 1, g: 0, b: 0 });
});

test("blending is clamped to the 0 to 1 opacity range", () => {
  assert.deepEqual(blend(rgb("#ff0000"), 5, rgb("#0000ff")), { r: 1, g: 0, b: 0 });
  assert.deepEqual(blend(rgb("#ff0000"), -2, rgb("#0000ff")), { r: 0, g: 0, b: 1 });
});

test("half opaque black over white is mid grey", () => {
  assert.deepEqual(blend(rgb("#000000"), 0.5, rgb("#ffffff")), { r: 0.5, g: 0.5, b: 0.5 });
});

test("contrast of half opaque black text on white matches the independent reference", () => {
  const effective = blend(rgb("#000000"), 0.5, rgb("#ffffff"));
  assert.ok(Math.abs(contrastRatio(effective, rgb("#ffffff")) - 3.9766) < 0.001);
});

test("contrast of quarter opaque black text on white matches the independent reference", () => {
  const effective = blend(rgb("#000000"), 0.25, rgb("#ffffff"));
  assert.ok(Math.abs(contrastRatio(effective, rgb("#ffffff")) - 1.834) < 0.001);
});

const hexCases: [string, string, number][] = [
  ["#ffffff", "#ffffff", 1],
  ["ffffff", "#ffffff", 1],
  ["#FFF", "#ffffff", 1],
  ["#f00", "#ff0000", 1],
  ["#f008", "#ff0000", 0x88 / 255],
  ["#00ff0080", "#00ff00", 0x80 / 255],
  ["  #123456  ", "#123456", 1],
];
for (const [input, hex, alpha] of hexCases) {
  test(`parses ${JSON.stringify(input)}`, () => {
    const parsed = parseHex(input);
    assert.ok(parsed);
    assert.equal(toHex(parsed.color), hex);
    assert.ok(Math.abs(parsed.alpha - alpha) < 1e-9);
  });
}

for (const bad of ["", "#", "#12", "#12345", "#1234567", "#gggggg", "red", "rgb(0,0,0)", "#ff ff ff"]) {
  test(`rejects ${JSON.stringify(bad)} as a colour`, () => {
    assert.equal(parseHex(bad), null);
  });
}

test("toHex rounds to 8 bits and clamps out of range channels", () => {
  assert.equal(toHex({ r: 0.5, g: 0, b: 1 }), "#8000ff");
  assert.equal(toHex({ r: 2, g: -1, b: 0.2 }), "#ff0033");
});

test("toHex round-trips every grey level", () => {
  for (let i = 0; i < 256; i++) {
    const hex = `#${i.toString(16).padStart(2, "0").repeat(3)}`;
    const parsed = parseHex(hex);
    assert.ok(parsed);
    assert.equal(toHex(parsed.color), hex);
  }
});
