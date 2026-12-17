import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { cleanFile, cli, dirtyFile, makeDir, write } from "./cli-helpers.js";

const setup = () => {
  const cwd = makeDir();
  write(cwd, "dirty.json", dirtyFile());
  return cwd;
};

test("a written baseline hides exactly the recorded findings", async () => {
  const cwd = setup();
  assert.equal((await cli(["dirty.json"], { cwd })).code, 1);

  const written = await cli(["dirty.json", "--write-baseline", "base.json"], { cwd });
  assert.equal(written.code, 0);
  assert.match(written.out, /^Recorded [1-9]\d* finding\(s\) in base\.json\.\n$/);

  const after = await cli(["dirty.json", "--baseline", "base.json", "--json", "--fail-on", "warn"], { cwd });
  assert.equal(after.code, 0);
  const report = JSON.parse(after.out) as { findings: unknown[] };
  assert.equal(report.findings.length, 0);
  assert.match(after.err, /[1-9]\d* known finding\(s\) hidden/);
});

test("a finding missing from the baseline is still reported and fails the run", async () => {
  const cwd = setup();
  await cli(["dirty.json", "--write-baseline", "base.json"], { cwd });
  const baseline = JSON.parse(readFileSync(join(cwd, "base.json"), "utf8")) as { findings: { rule: string }[] };
  baseline.findings = baseline.findings.filter((f) => f.rule !== "low-contrast");
  write(cwd, "base.json", baseline);

  const r = await cli(["dirty.json", "--baseline", "base.json", "--json"], { cwd });
  assert.equal(r.code, 1);
  const report = JSON.parse(r.out) as { findings: { rule: string }[] };
  assert.deepEqual(report.findings.map((f) => f.rule), ["low-contrast"]);
});

test("writing twice gives an identical, sorted file", async () => {
  const cwd = setup();
  await cli(["dirty.json", "--write-baseline", "a.json"], { cwd });
  await cli(["dirty.json", "--write-baseline", "b.json"], { cwd });
  const a = readFileSync(join(cwd, "a.json"), "utf8");
  assert.equal(a, readFileSync(join(cwd, "b.json"), "utf8"));
  const keys = (JSON.parse(a) as { findings: { rule: string; nodeId: string }[] }).findings.map((f) => JSON.stringify([f.rule, f.nodeId]));
  assert.deepEqual(keys, [...keys].sort());
});

test("a clean file records an empty baseline", async () => {
  const cwd = makeDir();
  write(cwd, "clean.json", cleanFile());
  const r = await cli(["clean.json", "--write-baseline", "base.json"], { cwd });
  assert.match(r.out, /^Recorded 0 finding/);
});

test("bad baselines and bad combinations are usage errors", async () => {
  const cwd = setup();
  write(cwd, "broken.json", "nope");
  write(cwd, "other.json", { version: 2, findings: [] });
  write(cwd, "entry.json", { version: 1, findings: [{ rule: "x" }] });
  for (const path of ["broken.json", "other.json", "entry.json", "missing.json"]) {
    const r = await cli(["dirty.json", "--baseline", path], { cwd });
    assert.equal(r.code, 2, path);
  }
  for (const extra of [["--baseline", "other.json"], ["--json"]]) {
    assert.equal((await cli(["dirty.json", "--write-baseline", "b.json", ...extra], { cwd })).code, 2);
  }
  const overwrite = await cli(["dirty.json", "--write-baseline", "dirty.json"], { cwd });
  assert.equal(overwrite.code, 2);
  assert.match(overwrite.err, /must not overwrite/);
});
