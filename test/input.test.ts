import assert from "node:assert/strict";
import { test } from "node:test";
import { LintError } from "../src/errors.js";
import { parseFigmaFile, validateFigmaFile } from "../src/input.js";
import { file, frame, page, resetIds } from "./helpers.js";

resetIds();

test("accepts a minimal valid file", () => {
  const parsed = parseFigmaFile(JSON.stringify(file([page("Page 1")])));
  assert.equal(parsed.document.type, "DOCUMENT");
});

test("accepts a file whose pages have nested children", () => {
  const f = file([page("P", [frame("A", {}, [frame("B")])])]);
  assert.equal(validateFigmaFile(f).document.children?.length, 1);
});

const invalid: [string, string, RegExp][] = [
  ["empty text", "", /not valid JSON/],
  ["truncated JSON", '{"document": {', /not valid JSON/],
  ["a JSON array", "[]", /not a JSON object/],
  ["a JSON string", '"x"', /not a JSON object/],
  ["null", "null", /not a JSON object/],
  ["no document", "{}", /no "document"/],
  ["document is a string", '{"document":"x"}', /no "document"/],
  ["document of the wrong type", '{"document":{"id":"0:0","name":"d","type":"FRAME"}}', /type DOCUMENT/],
  ["a node without id", '{"document":{"id":"0:0","name":"d","type":"DOCUMENT","children":[{"name":"p","type":"CANVAS"}]}}', /no string "id"/],
  ["a node without name", '{"document":{"id":"0:0","name":"d","type":"DOCUMENT","children":[{"id":"1:1","type":"CANVAS"}]}}', /no string "name"/],
  ["a node with a numeric type", '{"document":{"id":"0:0","name":"d","type":"DOCUMENT","children":[{"id":"1:1","name":"p","type":3}]}}', /no string "type"/],
  ["children that is not an array", '{"document":{"id":"0:0","name":"d","type":"DOCUMENT","children":{}}}', /not an array/],
  ["a child that is null", '{"document":{"id":"0:0","name":"d","type":"DOCUMENT","children":[null]}}', /not an object/],
];

for (const [label, text, pattern] of invalid) {
  test(`rejects ${label}`, () => {
    assert.throws(
      () => parseFigmaFile(text),
      (error: unknown) => error instanceof LintError && error.code === "invalid_file" && pattern.test(error.message),
    );
  });
}

test("the error message names where the broken node is", () => {
  const text = '{"document":{"id":"0:0","name":"d","type":"DOCUMENT","children":[{"id":"1:1","name":"Home","type":"CANVAS","children":[{"id":"1:2","type":"FRAME"}]}]}}';
  assert.throws(() => parseFigmaFile(text), /document > Home > #0 has no string "name"/);
});

test("validates a very deep tree without overflowing the stack", () => {
  let leaf = frame("leaf");
  for (let i = 0; i < 50_000; i++) leaf = frame(`n${i}`, {}, [leaf]);
  const f = file([page("deep", [leaf])]);
  assert.doesNotThrow(() => validateFigmaFile(f));
});
