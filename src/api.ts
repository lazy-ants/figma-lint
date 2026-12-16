import { LintError } from "./errors.js";
import { validateFigmaFile } from "./input.js";
import { isFileKey } from "./link.js";
import type { FigmaFile } from "./types.js";

/** The only host that ever receives the token. */
export const API_HOST = "https://api.figma.com";

export const DEFAULT_TIMEOUT_MS = 30_000;
export const DEFAULT_MAX_BYTES = 200 * 1024 * 1024;
export const DEFAULT_MAX_RETRIES = 2;
/** A Retry-After longer than this is not waited for; the caller gets a rate_limited error instead. */
export const MAX_RETRY_WAIT_MS = 60_000;

export interface FetchOptions {
  token: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
  maxRetries?: number;
  /** Replaced in tests so that retries do not sleep. */
  sleep?: (ms: number) => Promise<void>;
}

/** Removes the token from any text that is about to be shown to a user. */
export function redact(text: string, token: string): string {
  return token === "" ? text : text.split(token).join("***");
}

/** Reads Retry-After as seconds or as an HTTP date. Returns milliseconds, or null when it is missing or unreadable. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (header === null || header.trim() === "") return null;
  const trimmed = header.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  if (!/[a-z]/i.test(trimmed)) return null;
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? null : Math.max(0, date - now);
}

async function readCapped(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new LintError("too_large", `The file is ${Math.round(declared / 1024 / 1024)} MB, over the limit of ${Math.round(maxBytes / 1024 / 1024)} MB.`);
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new LintError("too_large", `The response is larger than the limit of ${Math.round(maxBytes / 1024 / 1024)} MB.`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function errorDetail(response: Response, token: string): Promise<string> {
  try {
    const body = JSON.parse(await readCapped(response, 64 * 1024)) as { err?: unknown; message?: unknown };
    const text = typeof body.err === "string" ? body.err : typeof body.message === "string" ? body.message : "";
    return text === "" ? "" : `: ${redact(text, token).slice(0, 200)}`;
  } catch {
    return "";
  }
}

/** Downloads a file with `GET /v1/files/:key`. Read-only; nothing is ever written to Figma. */
export async function fetchFigmaFile(fileKey: string, options: FetchOptions): Promise<FigmaFile> {
  if (!isFileKey(fileKey)) throw new LintError("invalid_input", `"${fileKey}" does not look like a Figma file key.`);
  const token = options.token.trim();
  if (token === "") throw new LintError("invalid_input", "A Figma token is required. Set FIGMA_TOKEN.");
  const doFetch = options.fetch ?? fetch;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const url = `${API_HOST}/v1/files/${fileKey}`;

  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await doFetch(url, {
        method: "GET",
        headers: { "X-Figma-Token": token, Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = (error as Error).name === "TimeoutError" || (error as Error).name === "AbortError";
      throw new LintError("api_error", timedOut ? `Figma did not answer within ${Math.round(timeoutMs / 1000)}s.` : `Could not reach Figma: ${redact((error as Error).message, token)}`, { cause: error });
    }

    if (response.status === 429) {
      const wait = retryAfterMs(response.headers.get("retry-after"));
      await response.body?.cancel();
      if (attempt >= maxRetries || (wait !== null && wait > MAX_RETRY_WAIT_MS)) {
        throw new LintError("rate_limited", `Figma is rate limiting this token${wait === null ? "" : `; try again in ${Math.ceil(wait / 1000)}s`}.`);
      }
      await sleep(wait ?? 2 ** attempt * 1000);
      continue;
    }
    if (response.status === 403) throw new LintError("api_error", `Figma rejected the token or the file is not shared with it (403)${await errorDetail(response, token)}.`);
    if (response.status === 404) throw new LintError("api_error", `File ${fileKey} was not found (404). Check the key.`);
    if (!response.ok) throw new LintError("api_error", `Figma answered ${response.status}${await errorDetail(response, token)}.`);

    const text = await readCapped(response, maxBytes);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new LintError("api_error", "Figma sent a response that is not JSON.", { cause: error });
    }
    return validateFigmaFile(parsed);
  }
}
