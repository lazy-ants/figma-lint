import assert from "node:assert/strict";
import { test } from "node:test";
import { LintError } from "../src/errors.js";
import { deepLink, isFileKey, parseFigmaUrl, parseNodeId } from "../src/link.js";

const KEY = "AbCdEf1234567890abcdEF";

const good: [string, string, string | undefined][] = [
  [`https://www.figma.com/design/${KEY}/My-file`, KEY, undefined],
  [`https://www.figma.com/file/${KEY}/My-file`, KEY, undefined],
  [`https://figma.com/design/${KEY}`, KEY, undefined],
  [`https://www.figma.com/design/${KEY}/My-file?node-id=12-34`, KEY, "12:34"],
  [`https://www.figma.com/design/${KEY}/My-file?node-id=1-2&t=abc`, KEY, "1:2"],
  [`https://www.figma.com/design/${KEY}/branch/ZyXwVu9876543210zyxwVU/My-file`, "ZyXwVu9876543210zyxwVU", undefined],
  [`https://www.figma.com/file/${KEY}?type=design&node-id=0-1&mode=design`, KEY, "0:1"],
];
for (const [url, key, nodeId] of good) {
  test(`parses ${url}`, () => {
    const target = parseFigmaUrl(url);
    assert.equal(target.fileKey, key);
    assert.equal(target.nodeId, nodeId);
  });
}

const bad: [string, RegExp][] = [
  ["not a url", /Not a valid URL/],
  [`http://www.figma.com/design/${KEY}`, /Only https/],
  [`https://evil.example/design/${KEY}`, /Only https/],
  [`https://www.figma.com.evil.example/design/${KEY}`, /Only https/],
  [`https://www.figma.com/board/${KEY}/Jam`, /must look like/],
  ["https://www.figma.com/design", /must look like/],
  ["https://www.figma.com/", /must look like/],
  ["https://www.figma.com/design/short", /does not look like a Figma file key/],
  [`https://www.figma.com/design/${KEY}!!/x`, /does not look like a Figma file key/],
];
for (const [input, pattern] of bad) {
  test(`rejects ${input}`, () => {
    assert.throws(() => parseFigmaUrl(input), (e: unknown) => e instanceof LintError && e.code === "invalid_input" && pattern.test(e.message));
  });
}

test("a file key is 10 to 64 letters and digits", () => {
  assert.equal(isFileKey(KEY), true);
  assert.equal(isFileKey("a".repeat(10)), true);
  assert.equal(isFileKey("a".repeat(9)), false);
  assert.equal(isFileKey("a".repeat(65)), false);
  assert.equal(isFileKey("abc def ghi jk"), false);
  assert.equal(isFileKey("../../etc/passwd"), false);
  assert.equal(isFileKey("file.json"), false);
});

test("a deep link replaces colons with dashes", () => {
  assert.equal(deepLink(KEY, "12:34"), `https://www.figma.com/design/${KEY}?node-id=12-34`);
});

test("a deep link encodes instance ids that contain semicolons", () => {
  assert.equal(deepLink(KEY, "I12:34;56:78"), `https://www.figma.com/design/${KEY}?node-id=I12-34%3B56-78`);
});

test("a deep link refuses a bad file key", () => {
  assert.throws(() => deepLink("nope", "1:2"), /file key/);
});

test("a deep link round-trips through the URL parser", () => {
  const target = parseFigmaUrl(deepLink(KEY, "100:200"));
  assert.deepEqual(target, { fileKey: KEY, nodeId: "100:200" });
});

test("parseNodeId reads both spellings and ids inside instances", () => {
  assert.equal(parseNodeId("12-34"), "12:34");
  assert.equal(parseNodeId(" 12:34 "), "12:34");
  assert.equal(parseNodeId("I12-34;56-78"), "I12:34;56:78");
});

test("parseNodeId refuses anything else", () => {
  for (const bad of ["", "12", "12:", "a:b", "12:34;", "12:34 56", "Checkout"]) {
    assert.throws(() => parseNodeId(bad), /does not look like a Figma node id/, bad);
  }
});
