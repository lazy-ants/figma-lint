import assert from "node:assert/strict";
import { test } from "node:test";
import { hiddenLayers as rule } from "../src/rules/hidden-layers.js";
import { frame, rect, text } from "./helpers.js";
import { run } from "./rule-helpers.js";

test("flags a hidden layer", () => {
  assert.equal(run(rule, [rect("Old", { visible: false })]).length, 1);
});

test("does not flag a visible layer or one with no visible property", () => {
  assert.equal(run(rule, [rect("A"), rect("B", { visible: true })]).length, 0);
});

test("reports only the outermost hidden layer", () => {
  const tree = frame("Old", { visible: false }, [frame("Inner", { visible: false }, [text("T")]), rect("R")]);
  const findings = run(rule, [tree]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0]?.nodeName, "Old");
});

test("counts what is inside the hidden layer", () => {
  const tree = frame("Old", { visible: false }, [frame("Inner", {}, [text("T")]), rect("R")]);
  assert.match(run(rule, [tree])[0]?.message ?? "", /hidden \(with 3 layers inside\)/);
});

test("uses the singular for one layer inside", () => {
  assert.match(run(rule, [frame("Old", { visible: false }, [rect("R")])])[0]?.message ?? "", /with 1 layer inside\)/);
});

test("says nothing about the inside of an empty hidden layer", () => {
  assert.doesNotMatch(run(rule, [rect("Old", { visible: false })])[0]?.message ?? "", /inside/);
});

test("finds a hidden layer in a visible parent", () => {
  const findings = run(rule, [frame("Card", {}, [text("Title"), rect("Old", { visible: false })])]);
  assert.deepEqual(findings.map((f) => f.nodeName), ["Old"]);
});

test("reports each separate hidden layer", () => {
  const findings = run(rule, [rect("A", { visible: false }), frame("B", {}, [rect("C", { visible: false })])]);
  assert.deepEqual(findings.map((f) => f.nodeName), ["A", "C"]);
});

test("a visible child of a hidden parent is not reported on its own", () => {
  assert.equal(run(rule, [frame("Old", { visible: false }, [rect("Kid", { visible: true })])]).length, 1);
});

test("handles a very deep hidden subtree without recursion", () => {
  let leaf = rect("leaf");
  for (let i = 0; i < 30_000; i++) leaf = frame(`n${i}`, {}, [leaf]);
  const [finding] = run(rule, [{ ...leaf, visible: false }]);
  assert.match(finding?.message ?? "", /with 30000 layers inside/);
});
