import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { dirtyFile, makeDir, write } from "./cli-helpers.js";

const BIN = fileURLToPath(new URL("../src/bin.ts", import.meta.url));

/** Runs the real entry point in a child process, the way a user or an MCP client would. */
function runBin(args: string[], input: string, env: Record<string, string> = {}): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", BIN, ...args], { env: { PATH: process.env["PATH"] ?? "", ...env }, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, out, err }));
    child.stdin.end(input);
  });
}

test("the CLI lints a file and its exit code reflects the findings", async () => {
  const dir = makeDir();
  const path = write(dir, "f.json", dirtyFile());
  const r = await runBin([path, "--json"], "");
  assert.equal(r.code, 1);
  assert.equal(JSON.parse(r.out).file.name, "Dirty file");
});

test("the CLI reads a file from stdin", async () => {
  const r = await runBin(["-", "--fail-on", "never"], JSON.stringify(dirtyFile()));
  assert.equal(r.code, 0);
  assert.match(r.out, /low-contrast/);
});

test("a usage error goes to stderr with exit code 2 and nothing on stdout", async () => {
  const r = await runBin(["--nope"], "");
  assert.equal(r.code, 2);
  assert.equal(r.out, "");
  assert.match(r.err, /^figma-lint: /);
});

test("the MCP server answers over real stdio and exits when the input closes", async () => {
  const input = [
    { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "explain_rule", arguments: { rule: "low-contrast" } } },
  ]
    .map((m) => JSON.stringify(m))
    .join("\n");
  const r = await runBin(["mcp"], `${input}\n`);
  assert.equal(r.code, 0);
  const lines = r.out.trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.equal(lines[0].result.serverInfo.name, "figma-lint");
  assert.match(lines[1].result.content[0].text, /^low-contrast \(error by default\)/);
});

test("the MCP server without a token reports the problem as a tool error, not a crash", async () => {
  const msg = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "audit_figma_file", arguments: { file: "AbCdEf1234567890abcdEF" } } };
  const r = await runBin(["mcp"], `${JSON.stringify(msg)}\n`);
  assert.equal(r.code, 0);
  const reply = JSON.parse(r.out.trim());
  assert.equal(reply.result.isError, true);
  assert.match(reply.result.content[0].text, /FIGMA_TOKEN is not set/);
});
