import assert from "node:assert/strict";
import { test } from "node:test";
import { exitCodeFor } from "../src/cli.js";
import { cleanFile, cli, dirtyFile, makeDir, warnOnlyFile, write } from "./cli-helpers.js";

const KEY = "AbCdEf1234567890abcdEF";

test("--help prints usage and exits 0", async () => {
  const r = await cli(["--help"]);
  assert.equal(r.code, 0);
  assert.match(r.out, /Usage:/);
  assert.match(r.out, /--fail-on/);
  assert.doesNotMatch(r.out, /\$VERSION/);
});

test("-h is the same as --help", async () => {
  assert.match((await cli(["-h"])).out, /Usage:/);
});

test("--version prints the package version", async () => {
  const r = await cli(["--version"]);
  assert.equal(r.code, 0);
  assert.match(r.out, /^\d+\.\d+\.\d+\n$/);
});

test("no arguments is a usage error", async () => {
  const r = await cli([]);
  assert.equal(r.code, 2);
  assert.match(r.err, /Nothing to lint/);
});

test("an unknown option is a usage error that points at --help", async () => {
  const r = await cli(["--nope"]);
  assert.equal(r.code, 2);
  assert.match(r.err, /Try --help/);
});

test("rules lists every rule", async () => {
  const r = await cli(["rules"]);
  assert.equal(r.code, 0);
  for (const id of ["default-layer-names", "no-auto-layout", "off-grid-spacing", "raw-colors", "unstyled-text", "low-contrast", "tiny-text", "hidden-layers", "empty-frames", "duplicate-component-names"]) {
    assert.match(r.out, new RegExp(id));
  }
});

test("explain prints the docs, options and the ignore hint", async () => {
  const r = await cli(["explain", "tiny-text"]);
  assert.equal(r.code, 0);
  assert.match(r.out, /^tiny-text \(warn by default\)/);
  assert.match(r.out, /minSize \(default 12\)/);
  assert.match(r.out, /@lint-ignore tiny-text/);
});

test("explain a rule without options has no options section", async () => {
  assert.doesNotMatch((await cli(["explain", "hidden-layers"])).out, /Options:/);
});

test("explain an unknown rule fails and lists the known ones", async () => {
  const r = await cli(["explain", "nope"]);
  assert.equal(r.code, 2);
  assert.match(r.err, /Unknown rule "nope". Known: default-layer-names/);
});

test("explain needs exactly one rule", async () => {
  assert.equal((await cli(["explain"])).code, 2);
  assert.equal((await cli(["explain", "a", "b"])).code, 2);
});

test("lints a file and exits 1 when there is an error", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", dirtyFile())], { cwd: dir });
  assert.equal(r.code, 1);
  assert.match(r.out, /low-contrast/);
  assert.match(r.out, /Dirty file/);
});

test("a relative path is resolved against the working directory", async () => {
  const dir = makeDir();
  write(dir, "f.json", dirtyFile());
  assert.equal((await cli(["f.json"], { cwd: dir })).code, 1);
});

test("a file with only warnings exits 0 by default", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", warnOnlyFile())], { cwd: dir });
  assert.equal(r.code, 0);
  assert.match(r.out, /default-layer-names/);
});

test("--fail-on warn fails on warnings", async () => {
  const dir = makeDir();
  assert.equal((await cli([write(dir, "f.json", warnOnlyFile()), "--fail-on", "warn"], { cwd: dir })).code, 1);
});

test("--fail-on never always exits 0", async () => {
  const dir = makeDir();
  assert.equal((await cli([write(dir, "f.json", dirtyFile()), "--fail-on", "never"], { cwd: dir })).code, 0);
});

test("--fail-on rejects other values", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", dirtyFile()), "--fail-on", "fatal"], { cwd: dir });
  assert.equal(r.code, 2);
  assert.match(r.err, /--fail-on must be error, warn or never/);
});

test("a clean file exits 0 and says so", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", cleanFile())], { cwd: dir });
  assert.equal(r.code, 0);
  assert.match(r.out, /No problems found/);
});

test("--json prints JSON", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", dirtyFile()), "--json"], { cwd: dir });
  assert.equal(JSON.parse(r.out).file.name, "Dirty file");
  assert.equal(r.code, 1);
});

test("--markdown prints Markdown", async () => {
  const dir = makeDir();
  assert.match((await cli([write(dir, "f.json", dirtyFile()), "--markdown"], { cwd: dir })).out, /^## Figma lint: Dirty file/);
});

test("--sarif prints SARIF", async () => {
  const dir = makeDir();
  assert.equal(JSON.parse((await cli([write(dir, "f.json", dirtyFile()), "--sarif"], { cwd: dir })).out).version, "2.1.0");
});

test("only one output format may be chosen", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", dirtyFile()), "--json", "--markdown"], { cwd: dir });
  assert.equal(r.code, 2);
  assert.match(r.err, /Choose one of/);
});

test("--file-key adds links to Figma", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", dirtyFile()), "--file-key", KEY, "--json"], { cwd: dir });
  assert.match(JSON.parse(r.out).findings[0].link, new RegExp(`^https://www.figma.com/design/${KEY}\\?node-id=1-\\d+$`));
});

test("without --file-key there are no links", async () => {
  const dir = makeDir();
  assert.equal(JSON.parse((await cli([write(dir, "f.json", dirtyFile()), "--json"], { cwd: dir })).out).findings[0].link, undefined);
});

test("--file-key must look like a key", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", dirtyFile()), "--file-key", "../x"], { cwd: dir });
  assert.equal(r.code, 2);
  assert.match(r.err, /does not look like a Figma file key/);
});

test("reads the file from stdin with -", async () => {
  const r = await cli(["-", "--json"], { stdin: JSON.stringify(dirtyFile()) });
  assert.equal(r.code, 1);
  assert.equal(JSON.parse(r.out).file.name, "Dirty file");
});

test("a missing file is a usage error", async () => {
  const r = await cli(["nope.json"]);
  assert.equal(r.code, 2);
  assert.match(r.err, /Cannot read nope\.json: no such file/);
});

test("invalid JSON is a usage error", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", "{")], { cwd: dir });
  assert.equal(r.code, 2);
  assert.match(r.err, /not valid JSON/);
});

test("a JSON file that is not a Figma file is a usage error", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", { hello: 1 })], { cwd: dir });
  assert.equal(r.code, 2);
  assert.match(r.err, /no "document"/);
});

test("two files are refused", async () => {
  const r = await cli(["a.json", "b.json"]);
  assert.equal(r.code, 2);
  assert.match(r.err, /Unexpected argument "b\.json"/);
});

test(".figma-lint.json in the working directory is used", async () => {
  const dir = makeDir();
  write(dir, ".figma-lint.json", { rules: { "low-contrast": "off" } });
  const r = await cli([write(dir, "f.json", dirtyFile()), "--json"], { cwd: dir });
  assert.equal(r.code, 0);
  assert.ok(!JSON.parse(r.out).findings.some((f: { rule: string }) => f.rule === "low-contrast"));
});

test("--config points at another file", async () => {
  const dir = makeDir();
  write(dir, "custom.json", { rules: { "low-contrast": "warn" } });
  assert.equal((await cli([write(dir, "f.json", dirtyFile()), "--config", "custom.json"], { cwd: dir })).code, 0);
});

test("a missing --config file is an error", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", dirtyFile()), "--config", "missing.json"], { cwd: dir });
  assert.equal(r.code, 2);
  assert.match(r.err, /Cannot read the config/);
});

test("an invalid config is an error that names the problem", async () => {
  const dir = makeDir();
  write(dir, ".figma-lint.json", { rules: { "tiny-txt": "off" } });
  const r = await cli([write(dir, "f.json", dirtyFile())], { cwd: dir });
  assert.equal(r.code, 2);
  assert.match(r.err, /Unknown rule "tiny-txt".*Did you mean "tiny-text"/);
});

test("exitCodeFor covers every combination", () => {
  assert.equal(exitCodeFor({ errors: 0, warnings: 0 }, "error"), 0);
  assert.equal(exitCodeFor({ errors: 0, warnings: 3 }, "error"), 0);
  assert.equal(exitCodeFor({ errors: 1, warnings: 0 }, "error"), 1);
  assert.equal(exitCodeFor({ errors: 0, warnings: 3 }, "warn"), 1);
  assert.equal(exitCodeFor({ errors: 0, warnings: 0 }, "warn"), 0);
  assert.equal(exitCodeFor({ errors: 5, warnings: 5 }, "never"), 0);
});

test("a path with spaces, # and % is read as it is", async () => {
  const dir = makeDir();
  const name = "my file #1 100%.json";
  write(dir, name, dirtyFile());
  assert.equal((await cli([name], { cwd: dir })).code, 1);
});

test("an absolute path ignores the working directory", async () => {
  const dir = makeDir();
  const path = write(dir, "f.json", dirtyFile());
  assert.equal((await cli([path], { cwd: makeDir() })).code, 1);
});

test("--node limits the report to one layer, in either spelling", async () => {
  const dir = makeDir();
  const f = dirtyFile();
  const hello = f.document.children?.[0]?.children?.[0]?.children?.[0]?.id as string;
  const path = write(dir, "f.json", f);
  for (const id of [hello, hello.replace(":", "-")]) {
    const r = await cli([path, "--json", "--node", id], { cwd: dir });
    assert.equal(r.code, 1);
    const findings = JSON.parse(r.out).findings as { nodeId: string }[];
    assert.ok(findings.length > 0 && findings.every((x) => x.nodeId === hello));
  }
});

test("--node with a malformed or unknown id exits 2", async () => {
  const dir = makeDir();
  const path = write(dir, "f.json", dirtyFile());
  const malformed = await cli([path, "--node", "Checkout"], { cwd: dir });
  assert.equal(malformed.code, 2);
  assert.match(malformed.err, /does not look like a Figma node id/);
  const unknown = await cli([path, "--node", "99-99"], { cwd: dir });
  assert.equal(unknown.code, 2);
  assert.match(unknown.err, /no layer with the id 99:99/);
});

test("--node cannot be combined with --write-baseline", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", dirtyFile()), "--node", "1-2", "--write-baseline", "b.json"], { cwd: dir });
  assert.equal(r.code, 2);
  assert.match(r.err, /cannot be combined with --node/);
});
