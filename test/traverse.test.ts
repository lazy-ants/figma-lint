import assert from "node:assert/strict";
import { test } from "node:test";
import { ancestors, pageOf, pathOf, walk } from "../src/traverse.js";
import { file, frame, group, page, rect, resetIds, text } from "./helpers.js";

function sample() {
  resetIds();
  return file([
    page("Home", [frame("Header", {}, [text("Title"), rect("Logo")]), frame("Footer", { visible: false }, [text("Legal")])]),
    page("Archive", [frame("Old", {}, [group("G", {}, [rect("R")])])]),
  ]);
}

function visits() {
  return [...walk(sample().document)];
}

test("visits nodes in document order, parents first", () => {
  assert.deepEqual(
    visits().map((v) => v.node.name),
    ["Document", "Home", "Header", "Title", "Logo", "Footer", "Legal", "Archive", "Old", "G", "R"],
  );
});

test("depth counts from the document", () => {
  const byName = Object.fromEntries(visits().map((v) => [v.node.name, v.depth]));
  assert.equal(byName["Document"], 0);
  assert.equal(byName["Home"], 1);
  assert.equal(byName["Title"], 3);
  assert.equal(byName["R"], 4);
});

test("index is the position among siblings", () => {
  const byName = Object.fromEntries(visits().map((v) => [v.node.name, v.index]));
  assert.equal(byName["Header"], 0);
  assert.equal(byName["Footer"], 1);
  assert.equal(byName["Logo"], 1);
  assert.equal(byName["Archive"], 1);
});

test("a hidden node hides its whole subtree", () => {
  const hidden = visits().filter((v) => v.hidden).map((v) => v.node.name);
  assert.deepEqual(hidden, ["Footer", "Legal"]);
});

test("a visible child of a hidden parent is still hidden", () => {
  const f = file([page("P", [frame("Hidden", { visible: false }, [frame("Inner", { visible: true })])])]);
  const inner = [...walk(f.document)].find((v) => v.node.name === "Inner");
  assert.equal(inner?.hidden, true);
});

test("the path starts at the page and ends at the node", () => {
  const title = visits().find((v) => v.node.name === "Title");
  assert.ok(title);
  assert.deepEqual(pathOf(title), ["Home", "Header", "Title"]);
});

test("the path of a page is the page name only", () => {
  const home = visits().find((v) => v.node.name === "Home");
  assert.ok(home);
  assert.deepEqual(pathOf(home), ["Home"]);
});

test("pageOf finds the enclosing page", () => {
  const all = visits();
  assert.equal(pageOf(all.find((v) => v.node.name === "R") as never)?.name, "Archive");
  assert.equal(pageOf(all.find((v) => v.node.name === "Home") as never)?.name, "Home");
  assert.equal(pageOf(all[0] as never), null);
});

test("ancestors run from the parent up to the document", () => {
  const logo = visits().find((v) => v.node.name === "Logo");
  assert.ok(logo);
  assert.deepEqual([...ancestors(logo)].map((v) => v.node.name), ["Header", "Home", "Document"]);
});

test("a node without children is visited once", () => {
  const f = file([page("P", [rect("Only")])]);
  assert.equal([...walk(f.document)].filter((v) => v.node.name === "Only").length, 1);
});

test("walks a 100000 level deep tree without overflowing the stack", () => {
  let leaf = frame("leaf");
  for (let i = 0; i < 100_000; i++) leaf = frame(`n${i}`, {}, [leaf]);
  const f = file([page("deep", [leaf])]);
  let count = 0;
  let maxDepth = 0;
  for (const v of walk(f.document)) {
    count++;
    maxDepth = Math.max(maxDepth, v.depth);
  }
  assert.equal(count, 100_003);
  assert.equal(maxDepth, 100_002);
});

test("walks half a million siblings", () => {
  const children = Array.from({ length: 500_000 }, (_, i) => rect(`r${i}`));
  const f = file([page("wide", [frame("row", {}, children)])]);
  let count = 0;
  for (const _ of walk(f.document)) count++;
  assert.equal(count, 500_003);
});

test("the path of a very deep node is built without recursion", () => {
  let leaf = frame("leaf");
  for (let i = 0; i < 20_000; i++) leaf = frame(`n${i}`, {}, [leaf]);
  const f = file([page("deep", [leaf])]);
  let last;
  for (const v of walk(f.document)) last = v;
  assert.ok(last);
  assert.equal(pathOf(last).length, 20_002);
});
