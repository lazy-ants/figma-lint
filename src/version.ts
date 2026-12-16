import { readFileSync } from "node:fs";

let cached: string | undefined;

/** The version in package.json, which sits next to src/ and dist/. */
export function version(): string {
  if (cached === undefined) {
    const text = readFileSync(new URL("../package.json", import.meta.url), "utf8");
    cached = (JSON.parse(text) as { version: string }).version;
  }
  return cached;
}
