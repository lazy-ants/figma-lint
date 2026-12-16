import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Io, run } from "../src/cli.js";
import { file, frame, page, rect, resetIds, solid, text } from "./helpers.js";

export interface Captured {
  code: number;
  out: string;
  err: string;
}

export function makeDir(): string {
  return mkdtempSync(join(tmpdir(), "figma-lint-cli-"));
}

export async function cli(argv: string[], options: { cwd?: string; stdin?: string; env?: Record<string, string>; fetch?: typeof fetch; input?: AsyncIterable<string | Uint8Array> } = {}): Promise<Captured> {
  let out = "";
  let err = "";
  const io: Io = {
    readStdin: async () => options.stdin ?? "",
    out: (t) => void (out += t),
    err: (t) => void (err += t),
    env: options.env ?? {},
    cwd: options.cwd ?? makeDir(),
    sleep: async () => {},
    ...(options.input ? { input: options.input } : {}),
    ...(options.fetch ? { fetch: options.fetch } : {}),
  };
  const code = await run(argv, io);
  return { code, out, err };
}

/** A file with one error (low contrast) and some warnings. */
export function dirtyFile() {
  resetIds();
  return file(
    [page("Home", [frame("Frame 1", {}, [text("Hello", { fills: [solid("#cccccc")] }), rect("Bg", { fills: [solid("#ff0000")] })])])],
    "Dirty file",
  );
}

/** A file with a warning only (default layer name). */
export function warnOnlyFile() {
  resetIds();
  return file([page("Home", [frame("Frame 3", { fills: [{ type: "GRADIENT_LINEAR" }] }, [text("Hello", { styles: { text: "S:1" }, fills: [{ type: "GRADIENT_LINEAR" }] })])])], "Warn only");
}

export function cleanFile() {
  resetIds();
  return file([page("Home", [frame("Card", { fills: [{ type: "IMAGE" }] }, [])])], "Clean file");
}

export function write(dir: string, name: string, value: unknown): string {
  const path = join(dir, name);
  writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value));
  return path;
}
