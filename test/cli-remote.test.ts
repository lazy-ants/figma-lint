import assert from "node:assert/strict";
import { test } from "node:test";
import { cli, dirtyFile, makeDir, write } from "./cli-helpers.js";

const KEY = "AbCdEf1234567890abcdEF";
const TOKEN = "figd_secret-token-123";

function stub(responses: Response[]) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), headers: (init?.headers ?? {}) as Record<string, string> });
    const next = responses.shift();
    if (!next) throw new Error("unexpected extra request");
    return next;
  }) as typeof fetch;
  return { fetch: fetchImpl, calls };
}

const ok = () => new Response(JSON.stringify(dirtyFile()), { status: 200 });

test("a figma.com link is downloaded with the token from FIGMA_TOKEN", async () => {
  const { fetch, calls } = stub([ok()]);
  const r = await cli([`https://www.figma.com/design/${KEY}/Name?node-id=1-2`, "--json"], { env: { FIGMA_TOKEN: TOKEN }, fetch });
  assert.equal(r.code, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, `https://api.figma.com/v1/files/${KEY}`);
  assert.equal(calls[0]?.headers["X-Figma-Token"], TOKEN);
});

test("a bare file key is downloaded too", async () => {
  const { fetch, calls } = stub([ok()]);
  await cli([KEY], { env: { FIGMA_TOKEN: TOKEN }, fetch });
  assert.equal(calls[0]?.url, `https://api.figma.com/v1/files/${KEY}`);
});

test("links to Figma are added automatically for a downloaded file", async () => {
  const { fetch } = stub([ok()]);
  const r = await cli([KEY, "--json"], { env: { FIGMA_TOKEN: TOKEN }, fetch });
  const parsed = JSON.parse(r.out);
  assert.equal(parsed.file.key, KEY);
  assert.match(parsed.findings[0].link, new RegExp(`design/${KEY}\\?node-id=`));
});

test("a missing token is a clear usage error and nothing is requested", async () => {
  const { fetch, calls } = stub([]);
  const r = await cli([KEY], { env: {}, fetch });
  assert.equal(r.code, 2);
  assert.match(r.err, /FIGMA_TOKEN/);
  assert.equal(calls.length, 0);
});

test("a blank token counts as missing", async () => {
  const { fetch } = stub([]);
  assert.equal((await cli([KEY], { env: { FIGMA_TOKEN: "  " }, fetch })).code, 2);
});

test("the token never appears in the output, even when Figma echoes it", async () => {
  const { fetch } = stub([new Response(JSON.stringify({ err: `nope ${TOKEN}` }), { status: 403 })]);
  const r = await cli([KEY], { env: { FIGMA_TOKEN: TOKEN }, fetch });
  assert.equal(r.code, 2);
  assert.ok(!r.out.includes(TOKEN) && !r.err.includes(TOKEN));
  assert.match(r.err, /rejected the token/);
});

test("an API error exits 2", async () => {
  const { fetch } = stub([new Response("{}", { status: 404 })]);
  const r = await cli([KEY], { env: { FIGMA_TOKEN: TOKEN }, fetch });
  assert.equal(r.code, 2);
  assert.match(r.err, /not found/);
});

test("a link to somewhere else is refused and nothing is requested", async () => {
  const { fetch, calls } = stub([]);
  const r = await cli(["https://evil.example/design/" + KEY], { env: { FIGMA_TOKEN: TOKEN }, fetch });
  assert.equal(r.code, 2);
  assert.match(r.err, /Only https:\/\/www\.figma\.com/);
  assert.equal(calls.length, 0);
});

test("a local file named like a key is read from disk, not downloaded", async () => {
  const dir = makeDir();
  write(dir, KEY, dirtyFile());
  const { fetch, calls } = stub([]);
  const r = await cli([KEY], { cwd: dir, env: { FIGMA_TOKEN: TOKEN }, fetch });
  assert.equal(r.code, 1);
  assert.equal(calls.length, 0);
});

test("a local .json path needs no token", async () => {
  const dir = makeDir();
  const r = await cli([write(dir, "f.json", dirtyFile())], { cwd: dir, env: {} });
  assert.equal(r.code, 1);
});

test("an explicit --file-key is replaced by the downloaded file's key", async () => {
  const { fetch } = stub([ok()]);
  const other = "ZyXwVu9876543210zyxwVU";
  const r = await cli([KEY, "--file-key", other, "--json"], { env: { FIGMA_TOKEN: TOKEN }, fetch });
  assert.equal(JSON.parse(r.out).file.key, KEY);
});

test("a name that is neither a key nor a file is reported as a missing file", async () => {
  const r = await cli(["design.json"], { env: { FIGMA_TOKEN: TOKEN } });
  assert.equal(r.code, 2);
  assert.match(r.err, /Cannot read design\.json/);
});

test("the help explains the token and where it is sent", async () => {
  const r = await cli(["--help"]);
  assert.match(r.out, /FIGMA_TOKEN/);
  assert.match(r.out, /api\.figma\.com and nowhere else/);
});
