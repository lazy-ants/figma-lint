import assert from "node:assert/strict";
import { test } from "node:test";
import { unstyledText as rule } from "../src/rules/unstyled-text.js";
import { frame, node, rect, text } from "./helpers.js";
import { run } from "./rule-helpers.js";

const alias = { type: "VARIABLE_ALIAS" as const, id: "VariableID:1:1" };

test("flags a text layer with no style", () => {
  assert.equal(run(rule, [text("Hello")]).length, 1);
});

test("mentions the font in the message", () => {
  const [f] = run(rule, [text("Hello", { style: { fontFamily: "Inter", fontSize: 14 } })]);
  assert.match(f?.message ?? "", /Text "Hello" \(Inter 14px\) has no text style/);
});

test("leaves the font out when the family is unknown", () => {
  assert.match(run(rule, [text("Hello", { style: { fontSize: 14 } })])[0]?.message ?? "", /\(14px\)/);
});

test("leaves the font out when there is no type style", () => {
  const n = text("Hello");
  delete n.style;
  assert.match(run(rule, [n])[0]?.message ?? "", /^Text "Hello" has no text style/);
});

test("a text style is accepted", () => {
  assert.equal(run(rule, [text("Hello", { styles: { text: "S:9" } })]).length, 0);
});

test("an empty style id is not a style", () => {
  assert.equal(run(rule, [text("Hello", { styles: { text: "" } })]).length, 1);
});

test("a fill style does not make text styled", () => {
  assert.equal(run(rule, [text("Hello", { styles: { fill: "S:1" } })]).length, 1);
});

test("a bound font size counts as tokenised", () => {
  assert.equal(run(rule, [text("Hello", { boundVariables: { fontSize: alias } })]).length, 0);
});

test("a bound font family counts as tokenised", () => {
  assert.equal(run(rule, [text("Hello", { boundVariables: { fontFamily: alias } })]).length, 0);
});

test("a bound fill does not tokenise the typography", () => {
  assert.equal(run(rule, [text("Hello", { boundVariables: { fills: [alias] } })]).length, 1);
});

test("only checks text layers", () => {
  assert.equal(run(rule, [frame("F"), rect("R"), node("INSTANCE", "I")]).length, 0);
});

test("checks nested text", () => {
  assert.deepEqual(run(rule, [frame("Card", {}, [text("Title"), text("Body", { styles: { text: "S:1" } })])]).map((f) => f.nodeName), ["Title"]);
});

test("skips text in hidden layers", () => {
  assert.equal(run(rule, [frame("Hidden", { visible: false }, [text("Title")])]).length, 0);
});
