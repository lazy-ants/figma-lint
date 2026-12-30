import assert from "node:assert/strict";
import { test } from "node:test";
import { lowContrast } from "../src/rules/low-contrast.js";
import { tinyText } from "../src/rules/tiny-text.js";
import { textParts } from "../src/text-parts.js";
import type { FigmaNode, FigmaTypeStyle } from "../src/types.js";
import { frame, solid, text } from "./helpers.js";
import { run } from "./rule-helpers.js";

/** Black 16px text, in which the characters marked with a digit use the style with that id. */
const mixed = (characters: string, marks: string, table: Record<string, FigmaTypeStyle>, extra: Partial<FigmaNode> = {}) =>
  text("Price", { characters, characterStyleOverrides: [...marks].map(Number), styleOverrideTable: table, ...extra });
const message = (rule: typeof tinyText, node: FigmaNode) => run(rule, [node]).map((f) => f.message);

test("small print inside a normal text is flagged", () => {
  assert.deepEqual(message(tinyText, mixed("Total tax", "000000222", { 2: { fontSize: 8 } })), ['Text "Price" has a part that is 8px, below the minimum of 12px.']);
});

test("the smallest part is reported, once", () => {
  assert.deepEqual(message(tinyText, mixed("abc", "012", { 1: { fontSize: 9 }, 2: { fontSize: 10 } })), ['Text "Price" has a part that is 9px, below the minimum of 12px.']);
});

test("a pale part of a dark text is flagged with its own colour", () => {
  assert.deepEqual(message(lowContrast, mixed("Total tax", "000000222", { 2: { fills: [solid("#cccccc")] } })), [
    'Text "Price" has a part with contrast 1.60:1 (#cccccc on #ffffff); text needs 4.5:1.',
  ]);
});

test("a part keeps what its style does not change", () => {
  // #808080 on white is 3.95:1, enough for large text only.
  const grey = { fills: [solid("#808080")] };
  assert.equal(run(lowContrast, [mixed("ab", "02", { 2: { fontSize: 24 } }, grey)]).length, 1);
  assert.equal(run(lowContrast, [mixed("ab", "22", { 2: { fontSize: 24 } }, grey)]).length, 0);
  assert.equal(run(lowContrast, [mixed("ab", "02", { 2: { fontSize: 14 } }, { ...grey, style: { fontSize: 24 } })]).length, 1);
});

test("the part furthest below its own requirement is reported", () => {
  const table = { 1: { fontSize: 24, fills: [solid("#999999")] }, 2: { fills: [solid("#949494")] } };
  // 2.84 of 3 is closer than 3.03 of 4.5.
  assert.match(message(lowContrast, mixed("abc", "012", table))[0] ?? "", /contrast 3\.03:1 \(#949494/);
});

test("the opacity of the layer and the background count for a part too", () => {
  const node = mixed("ab", "02", { 2: { fills: [solid("#ffffff")] } }, { fills: [solid("#dddddd")] });
  assert.equal(run(lowContrast, [frame("Dark", { fills: [solid("#000000")] }, [node])]).length, 0);
  node.opacity = 0.2;
  assert.equal(run(lowContrast, [frame("Dark", { fills: [solid("#000000")] }, [node])]).length, 1);
});

test("a part with a gradient or no visible fill does not stop the others from being judged", () => {
  const table = { 1: { fills: [{ type: "GRADIENT_LINEAR" }] }, 2: { fills: [solid("#cccccc")] }, 3: { fills: [solid("#ffffff", { visible: false })] } };
  assert.equal(run(lowContrast, [mixed("abcd", "0123", table)]).length, 1);
  assert.equal(run(lowContrast, [mixed("abd", "013", table)]).length, 0);
});

test("the default style is not judged when no character uses it", () => {
  const node = mixed("ab", "22", { 2: { fontSize: 16, fills: [solid("#000000")] } }, { style: { fontSize: 8 }, fills: [solid("#cccccc")] });
  assert.deepEqual([...run(tinyText, [node]), ...run(lowContrast, [node])], []);
});

test("one style for the whole text is not called a part", () => {
  assert.deepEqual(message(tinyText, mixed("ab", "22", { 2: { fontSize: 8 } })), ['Text "Price" is 8px, below the minimum of 12px.']);
});

test("characters after the end of the list use the default style", () => {
  const node = mixed("abc", "2", { 2: { fontSize: 14 } }, { style: { fontSize: 8 } });
  assert.match(message(tinyText, node)[0] ?? "", /has a part that is 8px/);
});

test("styles that only cover white space, or that no character uses, are left out", () => {
  const tiny = { 2: { fontSize: 2, fills: [solid("#ffffff")] } };
  for (const node of [mixed("a b", "020", tiny), mixed("a\nb", "020", tiny), mixed("ab", "", tiny)]) {
    assert.equal(textParts(node).length, 1);
    assert.deepEqual([...run(tinyText, [node]), ...run(lowContrast, [node])], []);
  }
});

test("an id that is missing from the table means the default style", () => {
  assert.deepEqual(run(tinyText, [mixed("ab", "07", {})]), []);
});
