import assert from "node:assert/strict";
import { test } from "node:test";
import { compileGlob, matchesAny } from "../src/glob.js";

const cases: [string, string, boolean][] = [
  ["Icon", "Icon", true],
  ["Icon", "icon", false],
  ["Icon", "Icons", false],
  ["Icon/*", "Icon/Arrow", true],
  ["Icon/*", "Icon/Arrow/Left", false],
  ["Icon/**", "Icon/Arrow/Left", true],
  ["**/Arrow", "Icon/Arrow", true],
  ["**/Arrow", "A/B/Arrow", true],
  ["**/Arrow", "Arrow", false],
  ["*", "Button", true],
  ["*", "A/B", false],
  ["**", "A/B/C", true],
  ["Frame *", "Frame 12", true],
  ["Frame ?", "Frame 1", true],
  ["Frame ?", "Frame 12", false],
  ["Frame ??", "Frame 12", true],
  ["*Logo*", "Brand Logo Dark", true],
  ["*Logo*", "Brand/Logo", false],
  ["a.b", "a.b", true],
  ["a.b", "aXb", false],
  ["(draft)", "(draft)", true],
  ["[x]", "[x]", true],
  ["$cost+tax", "$cost+tax", true],
  ["a|b", "a", false],
  ["a|b", "a|b", true],
  ["Line 1\nLine 2", "Line 1\nLine 2", true],
  ["**x", "a\nbx", true],
];
for (const [pattern, name, expected] of cases) {
  test(`glob ${JSON.stringify(pattern)} ${expected ? "matches" : "does not match"} ${JSON.stringify(name)}`, () => {
    assert.equal(compileGlob(pattern).test(name), expected);
  });
}

test("matchesAny is true when any pattern matches", () => {
  const patterns = [compileGlob("Icon/*"), compileGlob("Frame ?")];
  assert.equal(matchesAny(patterns, "Frame 1"), true);
  assert.equal(matchesAny(patterns, "Icon/Home"), true);
  assert.equal(matchesAny(patterns, "Other"), false);
  assert.equal(matchesAny([], "Other"), false);
});
