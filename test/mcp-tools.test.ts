import assert from "node:assert/strict";
import { test } from "node:test";
import { createMcpServer } from "../src/mcp/server.js";
import { DEFAULT_MAX_FINDINGS, createTools } from "../src/mcp/tools.js";
import { cli, dirtyFile, makeDir, write } from "./cli-helpers.js";
import { file, frame, page, rect, resetIds } from "./helpers.js";

const KEY = "AbCdEf1234567890abcdEF";
const TOKEN = "figd_secret-token-123";

function stubFetch(body: unknown, status = 200) {
  const calls: { url: string; token: string }[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), token: (init?.headers as Record<string, string>)["X-Figma-Token"] as string });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { fetch: fetchImpl, calls };
}

function harness(over: { token?: string | undefined; fetch?: typeof fetch; cwd?: string } = {}) {
  const tools = createTools({ token: "token" in over ? over.token : TOKEN, cwd: over.cwd ?? makeDir(), ...(over.fetch ? { fetch: over.fetch } : {}), sleep: async () => {} });
  const server = createMcpServer({ name: "figma-lint", version: "1", tools });
  let id = 0;
  return async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await server.handle({ jsonrpc: "2.0", id: ++id, method: "tools/call", params: { name, arguments: args } })) as any;
    return { text: r.result?.content?.[0]?.text as string, isError: r.result?.isError === true, error: r.error };
  };
}

test("exposes exactly the three read-only tools", () => {
  assert.deepEqual(createTools({ token: undefined, cwd: "." }).map((t) => t.name), ["audit_figma_file", "explain_rule", "check_contrast"]);
});

test("every tool has a description and an object schema that forbids extra properties", () => {
  for (const tool of createTools({ token: undefined, cwd: "." })) {
    assert.ok(tool.description.length > 20, tool.name);
    assert.equal(tool.inputSchema["type"], "object");
    if (tool.inputSchema["additionalProperties"] !== undefined) assert.equal(tool.inputSchema["additionalProperties"], false);
  }
});

test("audit_figma_file downloads the file and reports findings with links", async () => {
  const { fetch, calls } = stubFetch(dirtyFile());
  const r = await harness({ fetch })("audit_figma_file", { file: `https://www.figma.com/design/${KEY}/x` });
  assert.equal(r.isError, false);
  assert.match(r.text, /^## Figma lint: Dirty file/);
  assert.match(r.text, /low-contrast/);
  assert.match(r.text, new RegExp(`https://www.figma.com/design/${KEY}\\?node-id=1-\\d+`));
  assert.equal(calls[0]?.url, `https://api.figma.com/v1/files/${KEY}`);
  assert.equal(calls[0]?.token, TOKEN);
});

test("audit_figma_file accepts a bare file key", async () => {
  const { fetch, calls } = stubFetch(dirtyFile());
  await harness({ fetch })("audit_figma_file", { file: KEY });
  assert.equal(calls.length, 1);
});

test("audit_figma_file never puts the token in its output", async () => {
  const { fetch } = stubFetch(dirtyFile());
  assert.ok(!(await harness({ fetch })("audit_figma_file", { file: KEY })).text.includes(TOKEN));
});

test("audit_figma_file without a token says how to set it and requests nothing", async () => {
  const { fetch, calls } = stubFetch(dirtyFile());
  const r = await harness({ token: undefined, fetch })("audit_figma_file", { file: KEY });
  assert.equal(r.isError, true);
  assert.match(r.text, /FIGMA_TOKEN is not set/);
  assert.equal(calls.length, 0);
});

test("audit_figma_file refuses a link to another host before any request", async () => {
  const { fetch, calls } = stubFetch(dirtyFile());
  const r = await harness({ fetch })("audit_figma_file", { file: "https://evil.example/design/" + KEY });
  assert.equal(r.isError, true);
  assert.equal(calls.length, 0);
});

test("audit_figma_file validates its arguments", async () => {
  const call = harness({ fetch: stubFetch(dirtyFile()).fetch });
  assert.match((await call("audit_figma_file", {})).text, /"file" is required/);
  assert.match((await call("audit_figma_file", { file: 5 })).text, /"file" must be a string/);
  assert.match((await call("audit_figma_file", { file: "not a key" })).text, /figma\.com link or a file key/);
  assert.match((await call("audit_figma_file", { file: KEY, max_findings: 0 })).text, /"max_findings" must be a number from 1 to 500/);
  assert.match((await call("audit_figma_file", { file: KEY, max_findings: 501 })).text, /"max_findings"/);
  assert.match((await call("audit_figma_file", { file: KEY, max_findings: "5" })).text, /"max_findings"/);
});

test("audit_figma_file limits the findings and says so, errors first", async () => {
  const { fetch } = stubFetch(dirtyFile());
  const r = await harness({ fetch })("audit_figma_file", { file: KEY, max_findings: 1 });
  assert.match(r.text, /Showing the first 1 of \d+ findings\./);
  const rows = r.text.split("\n").filter((l) => l.startsWith("| error") || l.startsWith("| warn"));
  assert.equal(rows.length, 1);
  assert.ok(rows[0]?.startsWith("| error"));
});

test("audit_figma_file lists everything under the default limit without a note", async () => {
  const { fetch } = stubFetch(dirtyFile());
  assert.doesNotMatch((await harness({ fetch })("audit_figma_file", { file: KEY })).text, /Showing the first/);
});

test("the default limit caps a huge report", async () => {
  resetIds();
  const many = file([page("P", Array.from({ length: DEFAULT_MAX_FINDINGS + 50 }, () => frame("Frame 1", { fills: [{ type: "IMAGE" }] })))]);
  const r = await harness({ fetch: stubFetch(many).fetch })("audit_figma_file", { file: KEY });
  assert.match(r.text, new RegExp(`Showing the first ${DEFAULT_MAX_FINDINGS} of ${DEFAULT_MAX_FINDINGS + 50} findings`));
});

test("audit_figma_file uses .figma-lint.json from the server's directory", async () => {
  const dir = makeDir();
  write(dir, ".figma-lint.json", { rules: { "low-contrast": "off" } });
  const r = await harness({ fetch: stubFetch(dirtyFile()).fetch, cwd: dir })("audit_figma_file", { file: KEY });
  assert.doesNotMatch(r.text, /low-contrast/);
});

test("audit_figma_file passes API errors on as tool errors", async () => {
  const r = await harness({ fetch: stubFetch({ err: "nope" }, 403).fetch })("audit_figma_file", { file: KEY });
  assert.equal(r.isError, true);
  assert.match(r.text, /rejected the token/);
});

test("audit_figma_file reports a clean file", async () => {
  resetIds();
  const clean = file([page("P", [rect("Logo")])], "Clean");
  assert.match((await harness({ fetch: stubFetch(clean).fetch })("audit_figma_file", { file: KEY })).text, /No problems found/);
});

test("explain_rule explains a rule with its options", async () => {
  const r = await harness()("explain_rule", { rule: "off-grid-spacing" });
  assert.match(r.text, /^off-grid-spacing \(warn by default\)/);
  assert.match(r.text, /- base \(default 4\)/);
});

test("explain_rule without a rule lists them all", async () => {
  const r = await harness()("explain_rule", {});
  assert.equal(r.text.split("\n").length, 10);
  assert.match(r.text, /^default-layer-names \(warn\):/);
});

test("explain_rule rejects an unknown rule and lists the known ones", async () => {
  const r = await harness()("explain_rule", { rule: "nope" });
  assert.equal(r.isError, true);
  assert.match(r.text, /Unknown rule "nope". Known: default-layer-names/);
});

test("check_contrast: black on white is 21:1 and passes everything", async () => {
  const r = await harness()("check_contrast", { foreground: "#000", background: "#fff" });
  assert.match(r.text, /Contrast ratio: 21\.00:1 \(#000000 on #ffffff\)/);
  assert.match(r.text, /Normal text: AA pass \(4\.5:1\), AAA pass/);
  assert.match(r.text, /Large text: AA pass \(3:1\), AAA pass/);
});

test("check_contrast: #777777 on white fails AA for normal text but passes for large", async () => {
  const r = await harness()("check_contrast", { foreground: "#777777", background: "#ffffff" });
  assert.match(r.text, /4\.47:1/);
  assert.match(r.text, /Normal text: AA FAIL \(4\.5:1\), AAA FAIL \(7:1\)/);
  assert.match(r.text, /Large text: AA pass \(3:1\), AAA FAIL/);
});

test("check_contrast: font size decides which line applies", async () => {
  const call = harness();
  assert.match((await call("check_contrast", { foreground: "#808080", background: "#ffffff", font_size: 16 })).text, /counts as normal text, AA FAIL \(needs 4\.5:1\)/);
  assert.match((await call("check_contrast", { foreground: "#808080", background: "#ffffff", font_size: 24 })).text, /counts as large text, AA pass \(needs 3:1\)/);
  assert.match((await call("check_contrast", { foreground: "#808080", background: "#ffffff", font_size: 19, font_weight: 700 })).text, /large text, AA pass/);
});

test("check_contrast: a hex alpha and the opacity argument are combined", async () => {
  const call = harness();
  assert.match((await call("check_contrast", { foreground: "#00000066", background: "#ffffff" })).text, /2\.84:1 \(#999999 on #ffffff\), text at 40% opacity/);
  assert.match((await call("check_contrast", { foreground: "#000000", background: "#ffffff", opacity: 0.4 })).text, /2\.84:1/);
  assert.match((await call("check_contrast", { foreground: "#000000cc", background: "#ffffff", opacity: 0.5 })).text, /text at 40% opacity/);
});

test("check_contrast rejects bad input", async () => {
  const call = harness();
  assert.match((await call("check_contrast", { background: "#fff" })).text, /"foreground" is required/);
  assert.match((await call("check_contrast", { foreground: "red", background: "#fff" })).text, /"foreground" must be a hex colour/);
  assert.match((await call("check_contrast", { foreground: "#000", background: "blue" })).text, /"background" must be a hex colour/);
  assert.match((await call("check_contrast", { foreground: "#000", background: "#ffffff80" })).text, /must be opaque/);
  assert.match((await call("check_contrast", { foreground: "#000", background: "#fff", opacity: 2 })).text, /"opacity" must be a number from 0 to 1/);
  assert.match((await call("check_contrast", { foreground: "#000", background: "#fff", font_size: 0 })).text, /"font_size"/);
});

test("check_contrast needs no token or network", async () => {
  const r = await harness({ token: undefined })("check_contrast", { foreground: "#000", background: "#fff" });
  assert.equal(r.isError, false);
});

test("an unknown tool is a protocol error, not a tool error", async () => {
  const r = await harness()("write_figma_file", {});
  assert.equal(r.error.code, -32602);
});

async function* lines(items: unknown[]) {
  for (const item of items) yield `${JSON.stringify(item)}\n`;
}

test("`figma-lint mcp` speaks the protocol on stdin and stdout", async () => {
  const r = await cli(["mcp"], {
    input: lines([
      { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "check_contrast", arguments: { foreground: "#000", background: "#fff" } } },
    ]),
  });
  assert.equal(r.code, 0);
  assert.equal(r.err, "");
  const out = r.out.trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(out.map((o) => o.id), [1, 2, 3]);
  assert.equal(out[0].result.serverInfo.name, "figma-lint");
  assert.equal(out[1].result.tools.length, 3);
  assert.match(out[2].result.content[0].text, /21\.00:1/);
});

test("`figma-lint mcp` writes only protocol messages to stdout", async () => {
  const r = await cli(["mcp"], { input: lines([{ jsonrpc: "2.0", id: 1, method: "ping" }, "garbage"]) });
  for (const line of r.out.trim().split("\n")) assert.doesNotThrow(() => JSON.parse(line));
});

test("`figma-lint mcp` gets the token from the environment and uses it", async () => {
  const { fetch, calls } = stubFetch(dirtyFile());
  const r = await cli(["mcp"], {
    env: { FIGMA_TOKEN: TOKEN },
    fetch,
    input: lines([{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "audit_figma_file", arguments: { file: KEY } } }]),
  });
  assert.equal(calls[0]?.token, TOKEN);
  assert.ok(!r.out.includes(TOKEN));
});

test("`figma-lint mcp` takes no extra arguments", async () => {
  const r = await cli(["mcp", "extra"]);
  assert.equal(r.code, 2);
  assert.match(r.err, /takes no arguments/);
});

test("audit_figma_file reports on one layer when node is given, and refuses a malformed one before any request", async () => {
  const { fetch, calls } = stubFetch(dirtyFile());
  const bad = await harness({ fetch })("audit_figma_file", { file: KEY, node: "Home" });
  assert.equal(bad.isError, true);
  assert.equal(calls.length, 0);
  const r = await harness({ fetch })("audit_figma_file", { file: KEY, node: "1-1" });
  assert.equal(r.isError, false);
  assert.match(r.text, /in 1 layer\./);
});
