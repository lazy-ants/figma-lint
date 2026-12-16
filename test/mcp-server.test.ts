import assert from "node:assert/strict";
import { test } from "node:test";
import { LintError } from "../src/errors.js";
import { type McpTool, SUPPORTED_PROTOCOL_VERSIONS, createMcpServer } from "../src/mcp/server.js";

const echo: McpTool = {
  name: "echo",
  description: "Echoes text.",
  inputSchema: { type: "object", properties: { text: { type: "string" } } },
  run: (args) => `echo: ${String(args["text"] ?? "")}`,
};
const bad: McpTool = {
  name: "bad",
  description: "Always fails with a user error.",
  inputSchema: { type: "object" },
  run: () => {
    throw new LintError("invalid_input", "Give me a better input.");
  },
};
const crash: McpTool = {
  name: "crash",
  description: "Throws something unexpected.",
  inputSchema: { type: "object" },
  run: () => {
    throw new Error("secret internal detail /home/user/x");
  },
};
const slow: McpTool = { name: "slow", description: "async", inputSchema: { type: "object" }, run: async () => "done" };

const server = () => createMcpServer({ name: "figma-lint", version: "9.9.9", instructions: "Hello.", tools: [echo, bad, crash, slow] });
const call = async (message: unknown) => server().handle(message) as Promise<any>;
const req = (method: string, params?: unknown, id: number | string = 1) => ({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) });

test("initialize answers with the server info, tools capability and instructions", async () => {
  const r = await call(req("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "c", version: "1" } }));
  assert.equal(r.jsonrpc, "2.0");
  assert.equal(r.id, 1);
  assert.equal(r.result.protocolVersion, "2025-06-18");
  assert.deepEqual(r.result.serverInfo, { name: "figma-lint", version: "9.9.9" });
  assert.ok(r.result.capabilities.tools);
  assert.equal(r.result.instructions, "Hello.");
});

for (const version of SUPPORTED_PROTOCOL_VERSIONS) {
  test(`initialize echoes the supported version ${version}`, async () => {
    assert.equal((await call(req("initialize", { protocolVersion: version }))).result.protocolVersion, version);
  });
}

test("initialize answers with the newest version when the client's is unknown", async () => {
  assert.equal((await call(req("initialize", { protocolVersion: "1999-01-01" }))).result.protocolVersion, SUPPORTED_PROTOCOL_VERSIONS[0]);
});

test("initialize without a version still works", async () => {
  assert.equal((await call(req("initialize", {}))).result.protocolVersion, SUPPORTED_PROTOCOL_VERSIONS[0]);
  assert.ok((await call(req("initialize"))).result);
});

test("instructions are left out when not set", async () => {
  const s = createMcpServer({ name: "x", version: "1", tools: [] });
  assert.equal(((await s.handle(req("initialize", {}))) as any).result.instructions, undefined);
});

test("the initialized notification gets no response", async () => {
  assert.equal(await server().handle({ jsonrpc: "2.0", method: "notifications/initialized" }), null);
});

test("any notification gets no response, even an unknown one", async () => {
  assert.equal(await server().handle({ jsonrpc: "2.0", method: "whatever" }), null);
  assert.equal(await server().handle({ jsonrpc: "2.0", method: "tools/list" }), null);
});

test("ping answers with an empty result", async () => {
  assert.deepEqual((await call(req("ping"))).result, {});
});

test("string ids are echoed back", async () => {
  assert.equal((await call(req("ping", undefined, "abc-1"))).id, "abc-1");
});

test("tools/list returns every tool with a schema and read-only hints", async () => {
  const { tools } = (await call(req("tools/list"))).result;
  assert.deepEqual(tools.map((t: { name: string }) => t.name), ["echo", "bad", "crash", "slow"]);
  assert.equal(tools[0].description, "Echoes text.");
  assert.equal(tools[0].inputSchema.type, "object");
  assert.equal(tools[0].annotations.readOnlyHint, true);
  assert.equal(tools[0].annotations.destructiveHint, false);
});

test("tools/call returns the text as a content block", async () => {
  const r = await call(req("tools/call", { name: "echo", arguments: { text: "hi" } }));
  assert.deepEqual(r.result, { content: [{ type: "text", text: "echo: hi" }] });
});

test("tools/call awaits an async tool", async () => {
  assert.equal((await call(req("tools/call", { name: "slow" }))).result.content[0].text, "done");
});

test("tools/call without arguments passes an empty object", async () => {
  assert.equal((await call(req("tools/call", { name: "echo" }))).result.content[0].text, "echo: ");
});

test("a LintError becomes a tool result with isError and its message", async () => {
  const r = await call(req("tools/call", { name: "bad" }));
  assert.equal(r.error, undefined);
  assert.equal(r.result.isError, true);
  assert.equal(r.result.content[0].text, "Give me a better input.");
});

test("an unexpected error becomes isError without leaking its message", async () => {
  const stderr = process.stderr.write;
  process.stderr.write = (() => true) as typeof process.stderr.write;
  try {
    const r = await call(req("tools/call", { name: "crash" }));
    assert.equal(r.result.isError, true);
    assert.doesNotMatch(r.result.content[0].text, /secret|home/);
  } finally {
    process.stderr.write = stderr;
  }
});

test("an unknown tool is an invalid params error", async () => {
  const r = await call(req("tools/call", { name: "nope" }));
  assert.equal(r.error.code, -32602);
  assert.match(r.error.message, /Unknown tool: nope/);
});

test("tools/call without a name is invalid params", async () => {
  assert.equal((await call(req("tools/call", {}))).error.code, -32602);
  assert.equal((await call(req("tools/call", { name: 5 }))).error.code, -32602);
});

test("tools/call with non-object arguments is invalid params", async () => {
  assert.equal((await call(req("tools/call", { name: "echo", arguments: [1] }))).error.code, -32602);
  assert.equal((await call(req("tools/call", { name: "echo", arguments: "x" }))).error.code, -32602);
});

test("params that are not an object are invalid params", async () => {
  assert.equal((await call({ jsonrpc: "2.0", id: 1, method: "tools/list", params: [] })).error.code, -32602);
});

test("an unknown method is method not found", async () => {
  const r = await call(req("resources/list"));
  assert.equal(r.error.code, -32601);
  assert.equal(r.id, 1);
});

const invalid: [string, unknown][] = [
  ["a string", "hello"],
  ["null", null],
  ["a number", 5],
  ["a wrong jsonrpc version", { jsonrpc: "1.0", id: 1, method: "ping" }],
  ["a missing jsonrpc", { id: 1, method: "ping" }],
  ["a missing method", { jsonrpc: "2.0", id: 1 }],
  ["a numeric method", { jsonrpc: "2.0", id: 1, method: 7 }],
];
for (const [label, message] of invalid) {
  test(`${label} is an invalid request`, async () => {
    assert.equal((await call(message)).error.code, -32600);
  });
}

test("an invalid request keeps the id when it has a usable one", async () => {
  assert.equal((await call({ jsonrpc: "1.0", id: 42, method: "ping" })).id, 42);
  assert.equal((await call("x")).id, null);
});

test("an id that is null, boolean or an object is an invalid request", async () => {
  for (const id of [null, true, {}, [1]]) {
    const r = await call({ jsonrpc: "2.0", id, method: "ping" });
    assert.equal(r.error.code, -32600);
    assert.equal(r.id, null);
  }
});

test("a batch returns the responses in order and skips notifications", async () => {
  const r = await call([req("ping", undefined, 1), { jsonrpc: "2.0", method: "notifications/initialized" }, req("tools/list", undefined, 2)]);
  assert.equal(r.length, 2);
  assert.deepEqual(r.map((x: { id: number }) => x.id), [1, 2]);
});

test("a batch of only notifications gets no response", async () => {
  assert.equal(await server().handle([{ jsonrpc: "2.0", method: "a" }, { jsonrpc: "2.0", method: "b" }]), null);
});

test("an empty batch is an invalid request", async () => {
  assert.equal((await call([])).error.code, -32600);
});

test("a bad item in a batch does not stop the others", async () => {
  const r = await call([5, req("ping", undefined, 3)]);
  assert.equal(r[0].error.code, -32600);
  assert.deepEqual(r[1].result, {});
});

test("handleLine reports a parse error for broken JSON", async () => {
  const out = JSON.parse((await server().handleLine("{nope")) as string);
  assert.equal(out.error.code, -32700);
  assert.equal(out.id, null);
});

test("handleLine returns one line of JSON and null for notifications", async () => {
  const s = server();
  const line = (await s.handleLine(JSON.stringify(req("ping")))) as string;
  assert.ok(!line.includes("\n"));
  assert.equal(await s.handleLine(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })), null);
});

test("tool text with newlines stays on one output line", async () => {
  const s = createMcpServer({ name: "x", version: "1", tools: [{ ...echo, run: () => "a\nb\r\nc" }] });
  const line = (await s.handleLine(JSON.stringify(req("tools/call", { name: "echo" })))) as string;
  assert.ok(!line.includes("\n"));
  assert.equal(JSON.parse(line).result.content[0].text, "a\nb\r\nc");
});

async function* chunks(parts: (string | Uint8Array)[]) {
  for (const part of parts) yield part;
}

async function serveAll(parts: (string | Uint8Array)[]): Promise<any[]> {
  const out: string[] = [];
  await server().serve(chunks(parts), (line) => void out.push(line));
  return out.map((line) => {
    assert.ok(line.endsWith("\n") && line.indexOf("\n") === line.length - 1, "one message per line");
    return JSON.parse(line);
  });
}

test("serve answers each line in order", async () => {
  const out = await serveAll([`${JSON.stringify(req("ping", undefined, 1))}\n${JSON.stringify(req("ping", undefined, 2))}\n`]);
  assert.deepEqual(out.map((o) => o.id), [1, 2]);
});

test("serve joins a message split across chunks", async () => {
  const text = JSON.stringify(req("ping", undefined, 7));
  const out = await serveAll([text.slice(0, 10), text.slice(10), "\n"]);
  assert.deepEqual(out.map((o) => o.id), [7]);
});

test("serve accepts CRLF line endings and blank lines", async () => {
  const out = await serveAll([`\n\r\n${JSON.stringify(req("ping", undefined, 1))}\r\n\n`]);
  assert.equal(out.length, 1);
});

test("serve handles a last message without a trailing newline", async () => {
  assert.equal((await serveAll([JSON.stringify(req("ping"))])).length, 1);
});

test("serve decodes multibyte characters split across byte chunks", async () => {
  const bytes = new TextEncoder().encode(`${JSON.stringify(req("tools/call", { name: "echo", arguments: { text: "дизайн ✓" } }))}\n`);
  const cut = bytes.indexOf(0xd0) + 1;
  const out = await serveAll([bytes.slice(0, cut), bytes.slice(cut)]);
  assert.equal(out[0].result.content[0].text, "echo: дизайн ✓");
});

test("serve keeps going after a broken line", async () => {
  const out = await serveAll([`{broken\n${JSON.stringify(req("ping", undefined, 5))}\n`]);
  assert.equal(out[0].error.code, -32700);
  assert.equal(out[1].id, 5);
});

test("serve writes nothing for notifications and empty input", async () => {
  assert.deepEqual(await serveAll([]), []);
  assert.deepEqual(await serveAll([`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`]), []);
});
