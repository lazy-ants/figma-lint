import { LintError } from "../errors.js";

/** Newest first. The server answers with the client's version when it knows it, and with the newest otherwise. */
export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];

/**
 * Versions served in the modern form (revision 2026-07-28 and later): no initialize handshake, the version and the
 * client capabilities travel in `params._meta` of every request. Older versions are served through `initialize`.
 */
export const MODERN_PROTOCOL_VERSIONS = ["2026-07-28"];

export const META_PROTOCOL_VERSION = "io.modelcontextprotocol/protocolVersion";
export const META_CLIENT_CAPABILITIES = "io.modelcontextprotocol/clientCapabilities";
export const META_SERVER_INFO = "io.modelcontextprotocol/serverInfo";

export const MAX_LINE_BYTES = 64 * 1024 * 1024;

export const PARSE_ERROR = -32700;
export const INVALID_REQUEST = -32600;
export const METHOD_NOT_FOUND = -32601;
export const INVALID_PARAMS = -32602;
export const INTERNAL_ERROR = -32603;
export const UNSUPPORTED_PROTOCOL_VERSION = -32022;

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Returns the text for the model. Throw a LintError for a problem the caller can fix. */
  run(args: Record<string, unknown>): Promise<string> | string;
}

export interface McpServerOptions {
  name: string;
  version: string;
  instructions?: string;
  tools: McpTool[];
}

type Id = string | number;
interface Response {
  jsonrpc: "2.0";
  id: Id | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function failure(id: Id | null, code: number, message: string, data?: unknown): Response {
  return { jsonrpc: "2.0", id, error: { code, message, ...(data === undefined ? {} : { data }) } };
}

function success(id: Id, result: unknown): Response {
  return { jsonrpc: "2.0", id, result };
}

/**
 * A minimal MCP server over JSON-RPC 2.0. It supports initialize (older protocol versions), server/discover (revision
 * 2026-07-28 and later), ping, tools/list and tools/call, which is all a read-only tool server needs.
 * It has no state between requests: each request is judged on its own.
 */
export function createMcpServer(options: McpServerOptions) {
  const tools = new Map(options.tools.map((tool) => [tool.name, tool]));

  async function handleOne(message: unknown): Promise<Response | null> {
    if (!isObject(message) || message["jsonrpc"] !== "2.0" || typeof message["method"] !== "string") {
      const id = isObject(message) && (typeof message["id"] === "string" || typeof message["id"] === "number") ? message["id"] : null;
      return failure(id, INVALID_REQUEST, "Invalid request: expected a JSON-RPC 2.0 object with a method.");
    }
    const method = message["method"];
    const hasId = "id" in message;
    if (hasId && typeof message["id"] !== "string" && typeof message["id"] !== "number") {
      return failure(null, INVALID_REQUEST, "Invalid request: id must be a string or a number.");
    }
    // A notification has no id and never gets a response, whatever the method.
    if (!hasId) return null;
    const id = message["id"] as Id;
    const params = message["params"];
    if (params !== undefined && !isObject(params)) return failure(id, INVALID_PARAMS, "params must be an object.");

    // A request is in the modern form when it names its protocol version in `_meta`. `server/discover` only exists there.
    const meta = params?.["_meta"];
    const modern = isObject(meta) && META_PROTOCOL_VERSION in meta;
    if (method === "server/discover" && !modern) {
      return failure(id, INVALID_PARAMS, `server/discover needs params._meta with "${META_PROTOCOL_VERSION}" and "${META_CLIENT_CAPABILITIES}".`);
    }
    if (modern) {
      const requested = meta[META_PROTOCOL_VERSION];
      if (typeof requested !== "string") return failure(id, INVALID_PARAMS, `"${META_PROTOCOL_VERSION}" must be a string.`);
      if (!MODERN_PROTOCOL_VERSIONS.includes(requested)) {
        return failure(id, UNSUPPORTED_PROTOCOL_VERSION, "Unsupported protocol version", { supported: MODERN_PROTOCOL_VERSIONS, requested });
      }
      if (!isObject(meta[META_CLIENT_CAPABILITIES])) {
        return failure(id, INVALID_PARAMS, `params._meta needs "${META_CLIENT_CAPABILITIES}" as an object (an empty object is allowed).`);
      }
    }
    // Every result of the modern form carries resultType.
    const done = (result: Record<string, unknown>): Response => success(id, modern ? { resultType: "complete", ...result } : result);

    switch (method) {
      case "server/discover":
        return success(id, {
          resultType: "complete",
          supportedVersions: MODERN_PROTOCOL_VERSIONS,
          capabilities: { tools: { listChanged: false } },
          ttlMs: 0,
          cacheScope: "public",
          ...(options.instructions ? { instructions: options.instructions } : {}),
          _meta: { [META_SERVER_INFO]: { name: options.name, version: options.version } },
        });
      case "initialize": {
        const asked = params?.["protocolVersion"];
        const chosen = typeof asked === "string" && SUPPORTED_PROTOCOL_VERSIONS.includes(asked) ? asked : (SUPPORTED_PROTOCOL_VERSIONS[0] as string);
        return success(id, {
          protocolVersion: chosen,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: options.name, version: options.version },
          ...(options.instructions ? { instructions: options.instructions } : {}),
        });
      }
      case "ping":
        return success(id, {});
      case "tools/list":
        return done({
          tools: options.tools.map((tool) => ({
            name: tool.name,
            description: tool.description,
            inputSchema: tool.inputSchema,
            annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
          })),
        });
      case "tools/call": {
        const name = params?.["name"];
        if (typeof name !== "string") return failure(id, INVALID_PARAMS, "tools/call needs a tool name.");
        const tool = tools.get(name);
        if (!tool) return failure(id, INVALID_PARAMS, `Unknown tool: ${name}`);
        const args = params?.["arguments"];
        if (args !== undefined && !isObject(args)) return failure(id, INVALID_PARAMS, "arguments must be an object.");
        try {
          const text = await tool.run(args ?? {});
          return done({ content: [{ type: "text", text }] });
        } catch (error) {
          const text = error instanceof LintError ? error.message : "The tool failed with an unexpected error.";
          if (!(error instanceof LintError)) process.stderr.write(`figma-lint mcp: ${tool.name}: ${(error as Error).stack ?? String(error)}\n`);
          return done({ content: [{ type: "text", text }], isError: true });
        }
      }
      default:
        return failure(id, METHOD_NOT_FOUND, `Method not found: ${method}`);
    }
  }

  /** Handles one parsed message or batch. Returns what to send back, or null when nothing is due. */
  async function handle(message: unknown): Promise<Response | Response[] | null> {
    if (Array.isArray(message)) {
      if (message.length === 0) return failure(null, INVALID_REQUEST, "Invalid request: empty batch.");
      const responses: Response[] = [];
      for (const item of message) {
        const response = await handleOne(item);
        if (response) responses.push(response);
      }
      return responses.length > 0 ? responses : null;
    }
    return handleOne(message);
  }

  /** Handles one line of input and returns the line to write, if any. */
  async function handleLine(line: string): Promise<string | null> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return JSON.stringify(failure(null, PARSE_ERROR, "Parse error: the message is not valid JSON."));
    }
    const response = await handle(parsed);
    return response === null ? null : JSON.stringify(response);
  }

  /**
   * Reads newline-delimited messages until the input ends. Messages are handled one at a time, in order.
   * Only protocol messages are written with `write`.
   */
  async function serve(input: AsyncIterable<string | Uint8Array>, write: (line: string) => void): Promise<void> {
    let buffer = "";
    let skipping = false;
    const decoder = new TextDecoder();
    const emit = async (line: string): Promise<void> => {
      const trimmed = line.trim();
      if (trimmed === "") return;
      const out = await handleLine(trimmed);
      if (out !== null) write(`${out}\n`);
    };
    for await (const chunk of input) {
      buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (skipping) skipping = false;
        else await emit(line);
        newline = buffer.indexOf("\n");
      }
      if (buffer.length > MAX_LINE_BYTES) {
        write(`${JSON.stringify(failure(null, INVALID_REQUEST, "Message too large."))}\n`);
        buffer = "";
        skipping = true;
      }
    }
    if (!skipping) await emit(buffer);
  }

  return { handle, handleLine, serve };
}

export type McpServer = ReturnType<typeof createMcpServer>;
