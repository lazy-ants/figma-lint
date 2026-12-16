import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyFrames as rule } from "../src/rules/empty-frames.js";
import { component, frame, group, rect, solid } from "./helpers.js";
import { run } from "./rule-helpers.js";

test("flags a frame with no children and no paint", () => {
  assert.equal(run(rule, [frame("Ghost")]).length, 1);
});

test("flags a frame whose children array is empty", () => {
  assert.equal(run(rule, [frame("Ghost", { fills: [] }, [])]).length, 1);
});

test("flags a frame whose only paints are hidden", () => {
  assert.equal(run(rule, [frame("Ghost", { fills: [solid("#fff", { visible: false })], strokes: [solid("#000", { visible: false })] })]).length, 1);
});

test("does not flag a frame with a visible fill", () => {
  assert.equal(run(rule, [frame("Box", { fills: [solid("#ff0000")] })]).length, 0);
});

test("does not flag a frame with a visible stroke", () => {
  assert.equal(run(rule, [frame("Outline", { strokes: [solid("#000000")] })]).length, 0);
});

test("does not flag a frame with a gradient or image fill", () => {
  assert.equal(run(rule, [frame("G", { fills: [{ type: "GRADIENT_LINEAR" }] }), frame("I", { fills: [{ type: "IMAGE" }] })]).length, 0);
});

test("does not flag a frame with children", () => {
  assert.equal(run(rule, [frame("Card", {}, [rect("R")])]).length, 0);
});

test("only checks frames", () => {
  assert.equal(run(rule, [component("C"), group("G"), rect("R")]).length, 0);
});

test("the message names the frame", () => {
  assert.match(run(rule, [frame("Ghost")])[0]?.message ?? "", /^Frame "Ghost" is empty and paints nothing/);
});

test("a parent that only holds an empty frame is itself not empty", () => {
  assert.deepEqual(run(rule, [frame("Outer", {}, [frame("Inner")])]).map((f) => f.nodeName), ["Inner"]);
});

test("skips empty frames inside hidden layers", () => {
  assert.equal(run(rule, [frame("Hidden", { visible: false }, [frame("Ghost")])]).length, 0);
});
