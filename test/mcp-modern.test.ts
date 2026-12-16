import assert from "node:assert/strict";
import { test } from "node:test";
import { LintError } from "../src/errors.js";
import {
  META_CLIENT_CAPABILITIES,
  META_PROTOCOL_VERSION,
  META_SERVER_INFO,
  MODERN_PROTOCOL_VERSIONS,
  type McpTool,
  SUPPORTED_PROTOCOL_VERSIONS,
  UNSUPPORTED_PROTOCOL_VERSION,
  createMcpServer,
} from "../src/mcp/server.js";

const echo: McpTool = {
  name: "echo",
  description: "Echoes text.",
  inputSchema: { type: "object", properties: { text: { type: "string" } } },
  run: (args) => `echo: ${String(args["text"] ?? "")}`,
};
const bad: McpTool = {
  name: "bad",
  description: "Fails with a user error.",
  inputSchema: { type: "object" },
  run: () => {
    throw new LintError("invalid_input", "Give me a better input.");
  },
};

const make = () => createMcpServer({ name: "figma-lint", version: "9.9.9", instructions: "Hello.", tools: [echo, bad] });
const call = async (message: unknown) => make().handle(message) as Promise<any>;
const meta = (extra: Record<string, unknown> = {}) => ({
  [META_PROTOCOL_VERSION]: "2026-07-28",
  [META_CLIENT_CAPABILITIES]: {},
  ...extra,
});
const req = (method: string, params: Record<string, unknown> = {}, id: number | string = 1) => ({
  jsonrpc: "2.0",
  id,
  method,
  params: { _meta: meta(), ...params },
});

test("the meta keys use the names from the specification", () => {
  assert.equal(META_PROTOCOL_VERSION, "io.modelcontextprotocol/protocolVersion");
  assert.equal(META_CLIENT_CAPABILITIES, "io.modelcontextprotocol/clientCapabilities");
  assert.equal(META_SERVER_INFO, "io.modelcontextprotocol/serverInfo");
  assert.equal(UNSUPPORTED_PROTOCOL_VERSION, -32022);
});

test("modern versions are kept apart from the versions served through initialize", () => {
  assert.deepEqual(MODERN_PROTOCOL_VERSIONS, ["2026-07-28"]);
  for (const version of MODERN_PROTOCOL_VERSIONS) assert.ok(!SUPPORTED_PROTOCOL_VERSIONS.includes(version));
});

test("server/discover returns every required field", async () => {
  const r = await call(req("server/discover"));
  assert.equal(r.id, 1);
  assert.equal(r.result.resultType, "complete");
  assert.deepEqual(r.result.supportedVersions, ["2026-07-28"]);
  assert.deepEqual(r.result.capabilities, { tools: { listChanged: false } });
  assert.equal(typeof r.result.ttlMs, "number");
  assert.ok(r.result.cacheScope === "public" || r.result.cacheScope === "private");
});

test("server/discover has exactly the documented fields and no top-level serverInfo", async () => {
  const r = await call(req("server/discover"));
  assert.deepEqual(Object.keys(r.result).sort(), ["_meta", "cacheScope", "capabilities", "instructions", "resultType", "supportedVersions", "ttlMs"]);
  assert.equal("serverInfo" in r.result, false);
  assert.equal("protocolVersion" in r.result, false);
});

test("server/discover puts the server identity in _meta", async () => {
  const r = await call(req("server/discover"));
  assert.deepEqual(r.result._meta[META_SERVER_INFO], { name: "figma-lint", version: "9.9.9" });
});

test("server/discover leaves instructions out when there are none", async () => {
  const server = createMcpServer({ name: "x", version: "1", tools: [echo] });
  const r = (await server.handle(req("server/discover"))) as any;
  assert.equal("instructions" in r.result, false);
});

test("server/discover echoes the request id, string or number", async () => {
  assert.equal((await call(req("server/discover", {}, "abc"))).id, "abc");
  assert.equal((await call(req("server/discover", {}, 42))).id, 42);
});

test("server/discover is JSON-serialisable on one line", async () => {
  const line = JSON.stringify(await call(req("server/discover")));
  assert.ok(!line.includes("\n"));
  assert.deepEqual(JSON.parse(line).result.supportedVersions, ["2026-07-28"]);
});

test("server/discover without params is an invalid params error", async () => {
  const r = await call({ jsonrpc: "2.0", id: 1, method: "server/discover" });
  assert.equal(r.error.code, -32602);
  assert.equal(r.result, undefined);
});

test("server/discover with empty params is an invalid params error", async () => {
  assert.equal((await call({ jsonrpc: "2.0", id: 1, method: "server/discover", params: {} })).error.code, -32602);
});

test("server/discover with _meta but no protocol version is an invalid params error", async () => {
  const r = await call({ jsonrpc: "2.0", id: 1, method: "server/discover", params: { _meta: { [META_CLIENT_CAPABILITIES]: {} } } });
  assert.equal(r.error.code, -32602);
});

test("server/discover with a non-object _meta is an invalid params error", async () => {
  for (const value of [null, "x", 1, [], true]) {
    const r = await call({ jsonrpc: "2.0", id: 1, method: "server/discover", params: { _meta: value } });
    assert.equal(r.error.code, -32602, JSON.stringify(value));
  }
});

test("an unsupported version is answered with -32022 and the supported list", async () => {
  const r = await call({ jsonrpc: "2.0", id: 7, method: "tools/list", params: { _meta: meta({ [META_PROTOCOL_VERSION]: "1900-01-01" }) } });
  assert.equal(r.id, 7);
  assert.equal(r.error.code, -32022);
  assert.equal(r.error.message, "Unsupported protocol version");
  assert.deepEqual(r.error.data, { supported: ["2026-07-28"], requested: "1900-01-01" });
});

test("server/discover also rejects an unsupported version with -32022", async () => {
  const r = await call({ jsonrpc: "2.0", id: 1, method: "server/discover", params: { _meta: meta({ [META_PROTOCOL_VERSION]: "2027-01-01" }) } });
  assert.equal(r.error.code, -32022);
  assert.equal(r.error.data.requested, "2027-01-01");
});

test("a legacy version named in _meta is rejected, because legacy goes through initialize", async () => {
  const r = await call({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: meta({ [META_PROTOCOL_VERSION]: "2025-11-25" }) } });
  assert.equal(r.error.code, -32022);
  assert.deepEqual(r.error.data.supported, ["2026-07-28"]);
});

test("a protocol version that is not a string is an invalid params error", async () => {
  for (const value of [1, null, {}, [], true]) {
    const r = await call({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: meta({ [META_PROTOCOL_VERSION]: value }) } });
    assert.equal(r.error.code, -32602, JSON.stringify(value));
  }
});

test("missing client capabilities are an invalid params error", async () => {
  const r = await call({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: { [META_PROTOCOL_VERSION]: "2026-07-28" } } });
  assert.equal(r.error.code, -32602);
  assert.match(r.error.message, /clientCapabilities/);
});

test("client capabilities that are not an object are an invalid params error", async () => {
  for (const value of [null, "x", 1, [], true]) {
    const r = await call({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: meta({ [META_CLIENT_CAPABILITIES]: value }) } });
    assert.equal(r.error.code, -32602, JSON.stringify(value));
  }
});

test("an empty capabilities object is accepted", async () => {
  assert.equal((await call(req("tools/list"))).result.resultType, "complete");
});

test("optional client info and extra meta keys are tolerated", async () => {
  const message = { jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: meta({ "io.modelcontextprotocol/clientInfo": { name: "c", version: "1" }, progressToken: "p", other: 1 }) } };
  assert.equal((await call(message)).result.resultType, "complete");
});

test("modern tools/list carries resultType and the tools", async () => {
  const r = await call(req("tools/list"));
  assert.equal(r.result.resultType, "complete");
  assert.deepEqual(r.result.tools.map((t: any) => t.name), ["echo", "bad"]);
  assert.equal(r.result.tools[0].annotations.readOnlyHint, true);
});

test("the tool list is the same for every modern request", async () => {
  const a = await call(req("tools/list", {}, 1));
  const b = await call({ ...req("tools/list", {}, 2), params: { _meta: meta({ "io.modelcontextprotocol/clientInfo": { name: "other", version: "2" } }) } });
  assert.deepEqual(a.result, b.result);
});

test("modern tools/call carries resultType and content", async () => {
  const r = await call(req("tools/call", { name: "echo", arguments: { text: "hi" } }));
  assert.equal(r.result.resultType, "complete");
  assert.deepEqual(r.result.content, [{ type: "text", text: "echo: hi" }]);
  assert.equal("isError" in r.result, false);
});

test("modern tool failure keeps isError and carries resultType", async () => {
  const r = await call(req("tools/call", { name: "bad" }));
  assert.equal(r.result.resultType, "complete");
  assert.equal(r.result.isError, true);
  assert.equal(r.result.content[0].text, "Give me a better input.");
});

test("modern tools/call with an unknown tool is an invalid params error", async () => {
  assert.equal((await call(req("tools/call", { name: "nope" }))).error.code, -32602);
});

test("modern tools/call without a name is an invalid params error", async () => {
  assert.equal((await call(req("tools/call"))).error.code, -32602);
});

test("modern tools/call with missing capabilities never runs the tool", async () => {
  let runs = 0;
  const counted: McpTool = { name: "count", description: "d", inputSchema: { type: "object" }, run: () => (++runs, "ok") };
  const server = createMcpServer({ name: "x", version: "1", tools: [counted] });
  const r = (await server.handle({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { _meta: { [META_PROTOCOL_VERSION]: "2026-07-28" }, name: "count" } })) as any;
  assert.equal(r.error.code, -32602);
  assert.equal(runs, 0);
});

test("modern unknown method is method not found", async () => {
  assert.equal((await call(req("resources/list"))).error.code, -32601);
});

test("modern ping keeps the existing empty result (the modern ping shape was not verified)", async () => {
  const r = await call(req("ping"));
  assert.deepEqual(r.result, {});
});

test("a modern notification still gets no response", async () => {
  const r = await make().handle({ jsonrpc: "2.0", method: "notifications/cancelled", params: { _meta: meta() } });
  assert.equal(r, null);
});

test("a modern request needs no earlier initialize", async () => {
  const server = make();
  const first = (await server.handle(req("tools/call", { name: "echo", arguments: { text: "x" } }))) as any;
  assert.equal(first.result.content[0].text, "echo: x");
});

test("legacy initialize still works and is unchanged", async () => {
  const r = await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "c", version: "1" } } });
  assert.equal(r.result.protocolVersion, "2025-06-18");
  assert.deepEqual(r.result.serverInfo, { name: "figma-lint", version: "9.9.9" });
  assert.equal("resultType" in r.result, false);
});

test("legacy tools/list and tools/call results have no resultType", async () => {
  const list = await call({ jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert.equal("resultType" in list.result, false);
  const run = await call({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "echo", arguments: { text: "a" } } });
  assert.equal("resultType" in run.result, false);
  assert.deepEqual(run.result.content, [{ type: "text", text: "echo: a" }]);
});

test("legacy ping is still an empty object", async () => {
  assert.deepEqual((await call({ jsonrpc: "2.0", id: 1, method: "ping" })).result, {});
});

test("a client that probes with server/discover and then falls back to initialize is served", async () => {
  const server = make();
  const probe = (await server.handle({ jsonrpc: "2.0", id: 1, method: "server/discover" })) as any;
  assert.ok(probe.error);
  const init = (await server.handle({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "2024-11-05" } })) as any;
  assert.equal(init.result.protocolVersion, "2024-11-05");
  const list = (await server.handle({ jsonrpc: "2.0", id: 3, method: "tools/list" })) as any;
  assert.equal(list.result.tools.length, 2);
});

test("legacy and modern requests can be mixed on one server", async () => {
  const server = make();
  const modern = (await server.handle(req("tools/list", {}, 1))) as any;
  const legacy = (await server.handle({ jsonrpc: "2.0", id: 2, method: "tools/list" })) as any;
  assert.equal(modern.result.resultType, "complete");
  assert.equal("resultType" in legacy.result, false);
  assert.deepEqual(modern.result.tools, legacy.result.tools);
});

test("a batch can mix modern and legacy requests", async () => {
  const out = (await make().handle([req("server/discover", {}, 1), { jsonrpc: "2.0", id: 2, method: "ping" }])) as any[];
  assert.equal(out.length, 2);
  assert.equal(out[0].result.resultType, "complete");
  assert.deepEqual(out[1].result, {});
});

test("serve writes only protocol lines for modern requests and stops when input ends", async () => {
  const lines: string[] = [];
  async function* input() {
    yield JSON.stringify(req("server/discover", {}, 1)) + "\n";
    yield JSON.stringify(req("tools/call", { name: "echo", arguments: { text: "z" } }, 2)) + "\n";
    yield JSON.stringify({ jsonrpc: "2.0", method: "notifications/cancelled" }) + "\n";
  }
  await make().serve(input(), (line) => lines.push(line));
  assert.equal(lines.length, 2);
  for (const line of lines) {
    assert.ok(line.endsWith("\n"));
    assert.ok(!line.slice(0, -1).includes("\n"));
    assert.equal(JSON.parse(line).jsonrpc, "2.0");
  }
  assert.equal(JSON.parse(lines[1] as string).result.resultType, "complete");
});

test("serve answers a malformed line with a parse error and goes on", async () => {
  const lines: string[] = [];
  async function* input() {
    yield "{not json}\n";
    yield JSON.stringify(req("server/discover")) + "\n";
  }
  await make().serve(input(), (line) => lines.push(line));
  assert.equal(JSON.parse(lines[0] as string).error.code, -32700);
  assert.equal(JSON.parse(lines[1] as string).result.resultType, "complete");
});
