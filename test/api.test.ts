import assert from "node:assert/strict";
import { test } from "node:test";
import { API_HOST, fetchFigmaFile, redact, retryAfterMs } from "../src/api.js";
import { LintError } from "../src/errors.js";
import { file, page } from "./helpers.js";

const KEY = "AbCdEf1234567890abcdEF";
const TOKEN = "figd_secret-token-123";

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(responses: (Response | Error)[]): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
  return { fetch: fetchImpl, calls };
}

const json = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json", ...headers } });

const noSleep = async () => {};

async function expectError(promise: Promise<unknown>, code: string, pattern: RegExp): Promise<LintError> {
  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof LintError, String(error));
    assert.equal(error.code, code);
    assert.match(error.message, pattern);
    assert.ok(!error.message.includes(TOKEN), "the token must never be in an error message");
    return error;
  }
  throw new assert.AssertionError({ message: "expected a rejection" });
}

test("requests the file from api.figma.com with the token header", async () => {
  const { fetch, calls } = fakeFetch([json(file([page("P")]))]);
  const result = await fetchFigmaFile(KEY, { token: TOKEN, fetch });
  assert.equal(result.document.type, "DOCUMENT");
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, `${API_HOST}/v1/files/${KEY}`);
  assert.equal(new URL(calls[0]?.url ?? "").hostname, "api.figma.com");
  assert.equal((calls[0]?.init.headers as Record<string, string>)["X-Figma-Token"], TOKEN);
  assert.equal(calls[0]?.init.method, "GET");
});

test("never follows redirects, so the token cannot leave api.figma.com", async () => {
  const { fetch, calls } = fakeFetch([json(file([page("P")]))]);
  await fetchFigmaFile(KEY, { token: TOKEN, fetch });
  assert.equal(calls[0]?.init.redirect, "error");
});

test("sets a timeout signal", async () => {
  const { fetch, calls } = fakeFetch([json(file([page("P")]))]);
  await fetchFigmaFile(KEY, { token: TOKEN, fetch });
  assert.ok(calls[0]?.init.signal instanceof AbortSignal);
});

test("the token is trimmed", async () => {
  const { fetch, calls } = fakeFetch([json(file([page("P")]))]);
  await fetchFigmaFile(KEY, { token: `  ${TOKEN}\n`, fetch });
  assert.equal((calls[0]?.init.headers as Record<string, string>)["X-Figma-Token"], TOKEN);
});

test("an empty token is refused before any request", async () => {
  const { fetch, calls } = fakeFetch([]);
  await expectError(fetchFigmaFile(KEY, { token: "  ", fetch }), "invalid_input", /FIGMA_TOKEN/);
  assert.equal(calls.length, 0);
});

test("a bad file key is refused before any request", async () => {
  const { fetch, calls } = fakeFetch([]);
  for (const bad of ["x", "../../me", "abc/def/ghi/jkl", "key with space"]) {
    await expectError(fetchFigmaFile(bad, { token: TOKEN, fetch }), "invalid_input", /file key/);
  }
  assert.equal(calls.length, 0);
});

test("403 says the token was rejected and includes Figma's reason", async () => {
  const { fetch } = fakeFetch([json({ status: 403, err: "Invalid token" }, 403)]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch }), "api_error", /rejected the token.*\(403\): Invalid token/);
});

test("404 says the file was not found", async () => {
  const { fetch } = fakeFetch([json({ status: 404, err: "Not found" }, 404)]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch }), "api_error", /was not found \(404\)/);
});

test("a 500 is an api_error with the status", async () => {
  const { fetch } = fakeFetch([json({ err: "boom" }, 500)]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch }), "api_error", /answered 500: boom/);
});

test("an error body that echoes the token is redacted", async () => {
  const { fetch } = fakeFetch([json({ err: `bad token ${TOKEN}` }, 403)]);
  const error = await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch }), "api_error", /bad token \*\*\*/);
  assert.ok(!error.message.includes(TOKEN));
});

test("an error body that is not JSON still gives a clean message", async () => {
  const { fetch } = fakeFetch([new Response("<html>nope</html>", { status: 502 })]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch }), "api_error", /answered 502\.$/);
});

test("a long error text is cut", async () => {
  const { fetch } = fakeFetch([json({ err: "x".repeat(5000) }, 500)]);
  const error = await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch }), "api_error", /answered 500/);
  assert.ok(error.message.length < 300);
});

test("a network failure is an api_error and the token is redacted", async () => {
  const { fetch } = fakeFetch([new Error(`connect failed for ${TOKEN}`)]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch }), "api_error", /Could not reach Figma: connect failed for \*\*\*/);
});

test("a timeout is reported as such", async () => {
  const timeout = Object.assign(new Error("aborted"), { name: "TimeoutError" });
  const { fetch } = fakeFetch([timeout]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch, timeoutMs: 5000 }), "api_error", /did not answer within 5s/);
});

test("a body that is not JSON is an api_error", async () => {
  const { fetch } = fakeFetch([new Response("not json", { status: 200 })]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch }), "api_error", /not JSON/);
});

test("JSON that is not a file is an invalid_file error", async () => {
  const { fetch } = fakeFetch([json({ hello: 1 })]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch }), "invalid_file", /no "document"/);
});

test("429 waits for Retry-After and tries again", async () => {
  const waits: number[] = [];
  const { fetch, calls } = fakeFetch([json({}, 429, { "retry-after": "3" }), json(file([page("P")]))]);
  await fetchFigmaFile(KEY, { token: TOKEN, fetch, sleep: async (ms) => void waits.push(ms) });
  assert.deepEqual(waits, [3000]);
  assert.equal(calls.length, 2);
});

test("429 without Retry-After backs off exponentially", async () => {
  const waits: number[] = [];
  const { fetch } = fakeFetch([json({}, 429), json({}, 429), json(file([page("P")]))]);
  await fetchFigmaFile(KEY, { token: TOKEN, fetch, sleep: async (ms) => void waits.push(ms) });
  assert.deepEqual(waits, [1000, 2000]);
});

test("429 gives up after the retries and says so", async () => {
  const { fetch, calls } = fakeFetch([json({}, 429, { "retry-after": "1" }), json({}, 429, { "retry-after": "1" }), json({}, 429, { "retry-after": "1" })]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch, sleep: noSleep }), "rate_limited", /try again in 1s/);
  assert.equal(calls.length, 3);
});

test("maxRetries 0 does not retry", async () => {
  const { fetch, calls } = fakeFetch([json({}, 429, { "retry-after": "1" })]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch, maxRetries: 0, sleep: noSleep }), "rate_limited", /rate limiting/);
  assert.equal(calls.length, 1);
});

test("a Retry-After above the cap is not waited for", async () => {
  const waits: number[] = [];
  const { fetch, calls } = fakeFetch([json({}, 429, { "retry-after": "3600" })]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch, sleep: async (ms) => void waits.push(ms) }), "rate_limited", /try again in 3600s/);
  assert.deepEqual(waits, []);
  assert.equal(calls.length, 1);
});

test("a declared Content-Length above the cap is refused without reading", async () => {
  const { fetch } = fakeFetch([new Response("{}", { status: 200, headers: { "content-length": String(5 * 1024 * 1024) } })]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch, maxBytes: 1024 * 1024 }), "too_large", /over the limit of 1 MB/);
});

test("a body that grows past the cap is cut off even without Content-Length", async () => {
  const big = new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(600 * 1024)); c.enqueue(new Uint8Array(600 * 1024)); c.close(); } }), { status: 200 });
  const { fetch } = fakeFetch([big]);
  await expectError(fetchFigmaFile(KEY, { token: TOKEN, fetch, maxBytes: 1024 * 1024 }), "too_large", /larger than the limit/);
});

test("a body under the cap is accepted", async () => {
  const { fetch } = fakeFetch([json(file([page("P")]))]);
  assert.ok(await fetchFigmaFile(KEY, { token: TOKEN, fetch, maxBytes: 1024 * 1024 }));
});

test("redact removes every occurrence and leaves other text alone", () => {
  assert.equal(redact(`a ${TOKEN} b ${TOKEN}`, TOKEN), "a *** b ***");
  assert.equal(redact("nothing here", TOKEN), "nothing here");
  assert.equal(redact("text", ""), "text");
});

const retryCases: [string | null, number | null][] = [
  [null, null],
  ["", null],
  ["   ", null],
  ["5", 5000],
  ["0", 0],
  ["1.5", 1500],
  ["soon", null],
  ["-3", null],
];
for (const [header, expected] of retryCases) {
  test(`Retry-After ${JSON.stringify(header)} is ${expected}`, () => {
    assert.equal(retryAfterMs(header), expected);
  });
}

test("Retry-After as an HTTP date is relative to now", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  assert.equal(retryAfterMs("Thu, 01 Jan 2026 00:00:10 GMT", now), 10_000);
  assert.equal(retryAfterMs("Wed, 31 Dec 2025 23:59:00 GMT", now), 0);
});
