import { LintError } from "./errors.js";
import type { FigmaFile, FigmaNode } from "./types.js";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks that a parsed value is a Figma file response and returns it typed.
 * The walk is iterative so that very deep or wide documents cannot overflow the stack.
 */
export function validateFigmaFile(value: unknown): FigmaFile {
  if (!isObject(value)) {
    throw new LintError("invalid_file", "The file is not a JSON object.");
  }
  const document = value["document"];
  if (!isObject(document)) {
    throw new LintError("invalid_file", 'The file has no "document" object. Is this a response of GET /v1/files/:key?');
  }
  if (document["type"] !== "DOCUMENT") {
    throw new LintError("invalid_file", `The "document" node must have type DOCUMENT, found ${JSON.stringify(document["type"])}.`);
  }

  const stack: { node: unknown; where: string }[] = [{ node: document, where: "document" }];
  while (stack.length > 0) {
    const { node, where } = stack.pop() as { node: unknown; where: string };
    if (!isObject(node)) {
      throw new LintError("invalid_file", `${where} is not an object.`);
    }
    for (const key of ["id", "name", "type"] as const) {
      if (typeof node[key] !== "string") {
        throw new LintError("invalid_file", `${where} has no string "${key}".`);
      }
    }
    const children = node["children"];
    if (children === undefined) continue;
    if (!Array.isArray(children)) {
      throw new LintError("invalid_file", `${where} has a "children" value that is not an array.`);
    }
    for (let i = 0; i < children.length; i++) {
      const childName = isObject(children[i]) && typeof (children[i] as Record<string, unknown>)["name"] === "string"
        ? (children[i] as Record<string, unknown>)["name"]
        : `#${i}`;
      stack.push({ node: children[i], where: `${where} > ${String(childName)}` });
    }
  }
  return value as unknown as FigmaFile;
}

/** Parses JSON text and validates it as a Figma file. */
export function parseFigmaFile(text: string): FigmaFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new LintError("invalid_file", `The file is not valid JSON: ${(error as Error).message}`, { cause: error });
  }
  return validateFigmaFile(parsed);
}

export type { FigmaNode };
