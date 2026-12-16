import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyConfig } from "../src/config.js";
import { lint } from "../src/engine.js";
import { duplicateComponentNames as rule } from "../src/rules/duplicate-component-names.js";
import { component, file, frame, node, page } from "./helpers.js";
import { run } from "./rule-helpers.js";

test("flags the second component with the same name and points at the first", () => {
  const findings = run(rule, [component("Button"), component("Button")]);
  assert.equal(findings.length, 1);
  assert.match(findings[0]?.message ?? "", /^Component "Button" has the same name as Page \/ Button\./);
});

test("reports every later duplicate, not the first", () => {
  const a = component("Button", { id: "1:1" });
  const b = component("Button", { id: "2:2" });
  const c = component("Button", { id: "3:3" });
  assert.deepEqual(run(rule, [a, b, c]).map((f) => f.nodeId), ["2:2", "3:3"]);
});

test("names are compared ignoring case and surrounding spaces", () => {
  assert.equal(run(rule, [component("Button"), component(" button ")]).length, 1);
});

test("different names are fine", () => {
  assert.equal(run(rule, [component("Button"), component("Button Large")]).length, 0);
});

test("a single component is fine", () => {
  assert.equal(run(rule, [component("Button")]).length, 0);
});

test("component sets are compared too and are named as such", () => {
  const findings = run(rule, [node("COMPONENT_SET", "Card"), node("COMPONENT_SET", "Card")]);
  assert.match(findings[0]?.message ?? "", /^Component set "Card"/);
});

test("a component and a component set with one name clash", () => {
  assert.equal(run(rule, [component("Card"), node("COMPONENT_SET", "Card")]).length, 1);
});

test("variants inside a set are not compared with each other", () => {
  const set = node("COMPONENT_SET", "Button", {}, [component("Size=S"), component("Size=S"), component("Button")]);
  assert.equal(run(rule, [set]).length, 0);
});

test("a variant name does not clash with a top-level component", () => {
  const set = node("COMPONENT_SET", "Button", {}, [component("Icon")]);
  assert.equal(run(rule, [set, component("Icon")]).length, 0);
});

test("duplicates are found across pages", () => {
  const f = file([page("A", [component("Button")]), page("B", [frame("Wrap", {}, [component("Button")])])]);
  const findings = lint(f, emptyConfig(), { rules: [rule] }).findings;
  assert.equal(findings.length, 1);
  assert.deepEqual(findings[0]?.path, ["B", "Wrap", "Button"]);
  assert.match(findings[0]?.message ?? "", /as A \/ Button\./);
});

test("components in hidden layers are not compared", () => {
  assert.equal(run(rule, [component("Button"), frame("Old", { visible: false }, [component("Button")])]).length, 0);
});

test("a marker is not part of the name that is compared", () => {
  const findings = run(rule, [component("Button"), component("Button @lint-ignore tiny-text")]);
  assert.equal(findings.length, 1);
});

test("a duplicate can be silenced with a marker", () => {
  assert.equal(run(rule, [component("Button"), component("Button @lint-ignore duplicate-component-names")]).length, 0);
});

test("the state is per run, not shared between runs", () => {
  assert.equal(run(rule, [component("Button")]).length, 0);
  assert.equal(run(rule, [component("Button")]).length, 0);
});
