import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { type ConfigSchema, CONFIG_FILE, emptyConfig, loadConfig, parseConfig, validateConfig } from "../src/config.js";
import { LintError } from "../src/errors.js";

const schema: ConfigSchema = {
  "tiny-text": { minSize: { default: 12, min: 1, max: 100, description: "x" } },
  "off-grid-spacing": { base: { default: 4, min: 1, description: "x" } },
  "hidden-layers": {},
};

function invalid(value: unknown, pattern: RegExp): void {
  assert.throws(() => validateConfig(value, schema), (e: unknown) => e instanceof LintError && e.code === "invalid_config" && pattern.test(e.message));
}

test("an empty object is a valid config with no overrides", () => {
  assert.deepEqual(validateConfig({}, schema), emptyConfig());
});

test("accepts levels, options and ignore globs", () => {
  const config = validateConfig(
    { rules: { "tiny-text": "error", "hidden-layers": "off" }, options: { "off-grid-spacing": { base: 8 } }, ignore: ["Icon/*"] },
    schema,
  );
  assert.deepEqual(config, { rules: { "tiny-text": "error", "hidden-layers": "off" }, options: { "off-grid-spacing": { base: 8 } }, ignore: ["Icon/*"] });
});

for (const level of ["off", "warn", "error"]) {
  test(`accepts the level ${level}`, () => {
    assert.equal(validateConfig({ rules: { "tiny-text": level } }, schema).rules["tiny-text"], level);
  });
}

const failures: [string, unknown, RegExp][] = [
  ["a config that is an array", [], /must be a JSON object/],
  ["a config that is a string", "x", /must be a JSON object/],
  ["an unknown top-level key", { rule: {} }, /Unknown config key "rule".*Did you mean "rules"/],
  ["rules that is an array", { rules: [] }, /"rules" must be an object/],
  ["an unknown rule", { rules: { "tiny-txt": "warn" } }, /Unknown rule "tiny-txt".*Did you mean "tiny-text"/],
  ["an unrelated unknown rule lists the known ones", { rules: { banana: "warn" } }, /Known: tiny-text, off-grid-spacing, hidden-layers/],
  ["an invalid level", { rules: { "tiny-text": "fatal" } }, /level "fatal"/],
  ["a numeric level", { rules: { "tiny-text": 2 } }, /level 2/],
  ["a null level", { rules: { "tiny-text": null } }, /level null/],
  ["options that is a string", { options: "x" }, /"options" must be an object/],
  ["options for an unknown rule", { options: { nope: {} } }, /Unknown rule "nope" in "options"/],
  ["options that is not an object", { options: { "tiny-text": 3 } }, /must be an object/],
  ["an unknown option", { options: { "tiny-text": { minsize: 10 } } }, /Unknown option "minsize".*Did you mean "minSize"/],
  ["options for a rule without options", { options: { "hidden-layers": { x: 1 } } }, /has no options/],
  ["a string option value", { options: { "tiny-text": { minSize: "10" } } }, /finite number/],
  ["a NaN-like option value", { options: { "tiny-text": { minSize: null } } }, /finite number/],
  ["an option below its minimum", { options: { "tiny-text": { minSize: 0 } } }, /at least 1/],
  ["an option above its maximum", { options: { "tiny-text": { minSize: 101 } } }, /at most 100/],
  ["ignore that is a string", { ignore: "Icon" }, /array of layer-name globs/],
  ["an ignore entry that is a number", { ignore: [3] }, /"ignore"\[0\] must be a non-empty string/],
  ["an empty ignore entry", { ignore: ["ok", "  "] }, /"ignore"\[1\] must be a non-empty string/],
];
for (const [label, value, pattern] of failures) {
  test(`rejects ${label}`, () => invalid(value, pattern));
}

test("parseConfig reports invalid JSON", () => {
  assert.throws(() => parseConfig("{", schema), (e: unknown) => e instanceof LintError && e.code === "invalid_config" && /not valid JSON/.test(e.message));
});

test("parseConfig parses valid text", () => {
  assert.deepEqual(parseConfig('{"ignore":["A"]}', schema).ignore, ["A"]);
});

test("loadConfig falls back to the defaults when the default file is missing", () => {
  const dir = mkdtempSync(join(tmpdir(), "figma-lint-"));
  assert.deepEqual(loadConfig(schema, { cwd: dir }), emptyConfig());
});

test("loadConfig reads .figma-lint.json from the working directory", () => {
  const dir = mkdtempSync(join(tmpdir(), "figma-lint-"));
  writeFileSync(join(dir, CONFIG_FILE), '{"rules":{"tiny-text":"off"}}');
  assert.equal(loadConfig(schema, { cwd: dir }).rules["tiny-text"], "off");
});

test("loadConfig requires an explicit path to exist", () => {
  const dir = mkdtempSync(join(tmpdir(), "figma-lint-"));
  assert.throws(() => loadConfig(schema, { cwd: dir, path: "missing.json" }), /Cannot read the config/);
});

test("loadConfig reports a broken file as a config error", () => {
  const dir = mkdtempSync(join(tmpdir(), "figma-lint-"));
  writeFileSync(join(dir, CONFIG_FILE), "{not json");
  assert.throws(() => loadConfig(schema, { cwd: dir }), (e: unknown) => e instanceof LintError && e.code === "invalid_config");
});
