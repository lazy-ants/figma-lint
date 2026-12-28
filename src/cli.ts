import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { applyBaseline, createBaseline, parseBaseline } from "./baseline.js";
import { type FetchOptions, fetchFigmaFile } from "./api.js";
import { CONFIG_FILE, loadConfig } from "./config.js";
import { lint } from "./engine.js";
import { LintError } from "./errors.js";
import { formatJson } from "./format/json.js";
import { formatMarkdown } from "./format/markdown.js";
import { formatSarif } from "./format/sarif.js";
import { formatTable } from "./format/table.js";
import { createMcpServer } from "./mcp/server.js";
import { SERVER_INSTRUCTIONS, createTools } from "./mcp/tools.js";
import { parseFigmaFile } from "./input.js";
import { isFileKey, parseFigmaUrl, parseNodeId } from "./link.js";
import { allRules, configSchema, ruleById } from "./rules/index.js";
import { version } from "./version.js";

export interface Io {
  readStdin(): Promise<string>;
  /** The raw input stream, for the MCP server. */
  input?: AsyncIterable<string | Uint8Array>;
  out(text: string): void;
  err(text: string): void;
  env: Record<string, string | undefined>;
  cwd: string;
  /** Replaced in tests. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export const EXIT_OK = 0;
export const EXIT_FINDINGS = 1;
export const EXIT_USAGE = 2;

/** A local file larger than this is refused before it is read. */
export const MAX_LOCAL_FILE_BYTES = 256 * 1024 * 1024;

export const HELP = `figma-lint ${"$VERSION"}: a design-quality linter for Figma files

Usage:
  figma-lint <figma link | file key>  Download the file from Figma and lint it. Needs FIGMA_TOKEN.
  figma-lint <file.json | ->        Lint a saved file (the JSON of GET /v1/files/:key). "-" reads stdin.
  figma-lint mcp                    Run as an MCP server over stdio (read-only tools for AI assistants).
  figma-lint rules                  List the rules.
  figma-lint explain <rule>         Explain one rule and its options.
  figma-lint --help | --version

Options:
  --json                 Print JSON.
  --markdown             Print Markdown.
  --sarif                Print SARIF 2.1.0.
  --config <path>        Config file (default: ${CONFIG_FILE} in the current directory, if present).
  --fail-on <level>      Exit with 1 when there are findings at this level or above:
                         error (default), warn or never.
  --baseline <path>      Report only findings that are not in this baseline file.
  --write-baseline <path>  Record the current findings in a baseline file and exit 0.
  --node <id>            Report only on this layer and what is inside it. Takes the node-id of a
                         link (12-34) or the id from the API (12:34).
  --file-key <key>       Figma file key, to add links to Figma in the output.
  -h, --help             Show this help.
  -v, --version          Show the version.

The token is read from the FIGMA_TOKEN environment variable only, so it stays out of your shell history.
It is sent to api.figma.com and nowhere else. A node-id in a link is ignored; use --node.

Exit codes: 0 clean, 1 findings at or above --fail-on, 2 usage or input error.
`;

const OPTIONS = {
  json: { type: "boolean" },
  markdown: { type: "boolean" },
  sarif: { type: "boolean" },
  config: { type: "string" },
  "fail-on": { type: "string" },
  "file-key": { type: "string" },
  node: { type: "string" },
  baseline: { type: "string" },
  "write-baseline": { type: "string" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const;

type FailOn = "error" | "warn" | "never";

function usageError(message: string): LintError {
  return new LintError("invalid_input", message);
}

function rulesList(): string {
  const width = Math.max(...allRules.map((r) => r.id.length));
  const lines = allRules.map((r) => `${r.id.padEnd(width)}  ${r.severity.padEnd(5)}  ${r.summary}`);
  return `${lines.join("\n")}\n`;
}

function explain(id: string): string {
  const rule = ruleById(id);
  if (!rule) {
    throw usageError(`Unknown rule "${id}". Known: ${allRules.map((r) => r.id).join(", ")}.`);
  }
  const lines = [`${rule.id} (${rule.severity} by default)`, "", rule.summary, "", rule.docs];
  const options = Object.entries(rule.options);
  if (options.length > 0) {
    lines.push("", "Options:");
    for (const [name, spec] of options) lines.push(`  ${name} (default ${spec.default}): ${spec.description}`);
  }
  lines.push("", `Silence it for one layer by putting "@lint-ignore ${rule.id}" in the layer name, or turn it off in ${CONFIG_FILE}.`);
  return `${lines.join("\n")}\n`;
}

function readLocalFile(path: string, cwd: string): string {
  const full = resolve(cwd, path);
  let size: number;
  try {
    size = statSync(full).size;
  } catch (error) {
    throw usageError(`Cannot read ${path}: ${(error as NodeJS.ErrnoException).code === "ENOENT" ? "no such file" : (error as Error).message}`);
  }
  if (size > MAX_LOCAL_FILE_BYTES) throw usageError(`${path} is ${Math.round(size / 1024 / 1024)} MB, over the limit of ${MAX_LOCAL_FILE_BYTES / 1024 / 1024} MB.`);
  return readFileSync(full, "utf8");
}

/** Runs the command line. Returns the exit code and never calls process.exit. */
export async function run(argv: string[], io: Io): Promise<number> {
  try {
    return await execute(argv, io);
  } catch (error) {
    if (error instanceof LintError) {
      io.err(`figma-lint: ${error.message}\n`);
      return EXIT_USAGE;
    }
    throw error;
  }
}

async function execute(argv: string[], io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
  } catch (error) {
    throw usageError(`${(error as Error).message}. Try --help.`);
  }
  const { values, positionals } = parsed;
  if (values.help) {
    io.out(HELP.replace("$VERSION", version()));
    return EXIT_OK;
  }
  if (values.version) {
    io.out(`${version()}\n`);
    return EXIT_OK;
  }
  const [command, ...rest] = positionals;
  if (command === undefined) throw usageError("Nothing to lint. Pass a file, or use --help.");
  if (command === "mcp") {
    if (rest.length > 0) throw usageError("figma-lint mcp takes no arguments. Set FIGMA_TOKEN in the environment.");
    const server = createMcpServer({
      name: "figma-lint",
      version: version(),
      instructions: SERVER_INSTRUCTIONS,
      tools: createTools({ token: io.env["FIGMA_TOKEN"], cwd: io.cwd, ...(io.fetch ? { fetch: io.fetch } : {}), ...(io.sleep ? { sleep: io.sleep } : {}) }),
    });
    await server.serve(io.input ?? (async function* () {})(), (line) => io.out(line));
    return EXIT_OK;
  }
  if (command === "rules") {
    io.out(rulesList());
    return EXIT_OK;
  }
  if (command === "explain") {
    if (rest.length !== 1) throw usageError("Usage: figma-lint explain <rule>");
    io.out(explain(rest[0] as string));
    return EXIT_OK;
  }
  if (rest.length > 0) throw usageError(`Unexpected argument "${rest[0]}". Pass one file.`);

  const formats = [values.json, values.markdown, values.sarif].filter(Boolean).length;
  if (formats > 1) throw usageError("Choose one of --json, --markdown and --sarif.");
  const failOn = (values["fail-on"] ?? "error") as string;
  if (failOn !== "error" && failOn !== "warn" && failOn !== "never") throw usageError(`--fail-on must be error, warn or never, not "${failOn}".`);
  const fileKey = values["file-key"];
  if (fileKey !== undefined && !isFileKey(fileKey)) throw usageError(`"${fileKey}" does not look like a Figma file key.`);

  const nodeId = values.node === undefined ? undefined : parseNodeId(values.node);

  const writeBaseline = values["write-baseline"];
  if (writeBaseline !== undefined) {
    if (values.baseline !== undefined || formats > 0) throw usageError("--write-baseline cannot be combined with --baseline, --json, --markdown or --sarif.");
    if (nodeId !== undefined) throw usageError("--write-baseline records the whole file and cannot be combined with --node.");
    if (resolve(io.cwd, writeBaseline) === resolve(io.cwd, command)) throw usageError("--write-baseline must not overwrite the file being linted.");
  }
  // Read before any download, so a broken baseline fails fast.
  const baseline = values.baseline === undefined ? undefined : parseBaseline(readLocalFile(values.baseline, io.cwd), values.baseline);

  const config = loadConfig(configSchema(), values.config === undefined ? { cwd: io.cwd } : { cwd: io.cwd, path: values.config });
  const target = classify(command, io.cwd);
  let file;
  let resolvedKey = fileKey;
  if (target.kind === "remote") {
    const token = io.env["FIGMA_TOKEN"];
    if (token === undefined || token.trim() === "") throw usageError("Set the FIGMA_TOKEN environment variable to a Figma personal access token to lint a file from Figma.");
    const fetchOptions: FetchOptions = { token, ...(io.fetch ? { fetch: io.fetch } : {}), ...(io.sleep ? { sleep: io.sleep } : {}) };
    file = await fetchFigmaFile(target.fileKey, fetchOptions);
    resolvedKey = target.fileKey;
  } else {
    file = parseFigmaFile(target.kind === "stdin" ? await io.readStdin() : readLocalFile(command, io.cwd));
  }
  let result = lint(file, config, { ...(resolvedKey === undefined ? {} : { fileKey: resolvedKey }), ...(nodeId === undefined ? {} : { nodeId }) });
  if (writeBaseline !== undefined) {
    const next = createBaseline(result.findings);
    try {
      writeFileSync(resolve(io.cwd, writeBaseline), `${JSON.stringify(next, null, 2)}\n`);
    } catch (error) {
      throw usageError(`Cannot write ${writeBaseline}: ${(error as Error).message}`);
    }
    io.out(`Recorded ${next.findings.length} finding(s) in ${writeBaseline}.\n`);
    return EXIT_OK;
  }
  if (baseline) {
    const filtered = applyBaseline(result, baseline);
    result = filtered.result;
    // On stderr, so that the report on stdout stays machine readable.
    io.err(`figma-lint: ${filtered.suppressed} known finding(s) hidden by the baseline.\n`);
  }
  const meta = { ...(file.name ? { fileName: file.name } : {}), ...(resolvedKey ? { fileKey: resolvedKey } : {}) };

  io.out(values.json ? formatJson(result, meta) : values.markdown ? formatMarkdown(result, meta) : values.sarif ? formatSarif(result, meta, version()) : formatTable(result, meta));
  return exitCodeFor(result.stats, failOn as FailOn);
}

type Target = { kind: "stdin" } | { kind: "local" } | { kind: "remote"; fileKey: string };

/** A link or a bare key is downloaded. An existing path, or anything else, is a local file. */
function classify(command: string, cwd: string): Target {
  if (command === "-") return { kind: "stdin" };
  if (/^https?:\/\//i.test(command)) return { kind: "remote", fileKey: parseFigmaUrl(command).fileKey };
  if (!existsSync(resolve(cwd, command)) && isFileKey(command)) return { kind: "remote", fileKey: command };
  return { kind: "local" };
}

export function exitCodeFor(stats: { errors: number; warnings: number }, failOn: FailOn): number {
  if (failOn === "never") return EXIT_OK;
  if (stats.errors > 0) return EXIT_FINDINGS;
  if (failOn === "warn" && stats.warnings > 0) return EXIT_FINDINGS;
  return EXIT_OK;
}
