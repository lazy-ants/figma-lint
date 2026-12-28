import { LintError } from "./errors.js";

const KEY_PATTERN = /^[A-Za-z0-9]{10,64}$/;

export interface FigmaTarget {
  fileKey: string;
  /** Node id in API form (1:2), when the URL pointed at a node. */
  nodeId?: string;
}

export function isFileKey(value: string): boolean {
  return KEY_PATTERN.test(value);
}

/**
 * Reads the file key from a figma.com URL. Supported forms:
 * /design/:key/..., /file/:key/... and branches (/design/:key/branch/:branchKey/...), where the branch key wins.
 */
export function parseFigmaUrl(input: string): FigmaTarget {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new LintError("invalid_input", `Not a valid URL: ${input}`);
  }
  if (url.protocol !== "https:" || (url.hostname !== "www.figma.com" && url.hostname !== "figma.com")) {
    throw new LintError("invalid_input", "Only https://www.figma.com/design/... and /file/... links are supported.");
  }
  const parts = url.pathname.split("/").filter(Boolean);
  const kind = parts[0];
  if ((kind !== "design" && kind !== "file") || parts.length < 2) {
    throw new LintError("invalid_input", "The link must look like https://www.figma.com/design/<file key>/<name>.");
  }
  let key = parts[1] as string;
  if (parts[2] === "branch" && parts[3]) key = parts[3];
  if (!isFileKey(key)) {
    throw new LintError("invalid_input", `"${key}" does not look like a Figma file key.`);
  }
  const target: FigmaTarget = { fileKey: key };
  const nodeParam = url.searchParams.get("node-id");
  if (nodeParam) target.nodeId = nodeParam.replace(/-/g, ":");
  return target;
}

/** A node id as written in a link (1-2) or by the API (1:2), in API form. Ids inside instances look like I1:2;3:4. */
export function parseNodeId(text: string): string {
  const id = text.trim().replace(/-/g, ":");
  if (!/^I?\d+:\d+(;\d+:\d+)*$/.test(id)) {
    throw new LintError("invalid_input", `"${text}" does not look like a Figma node id such as 12:34 or 12-34.`);
  }
  return id;
}

/** A link that opens the node in Figma. Colons in the node id become dashes, as Figma writes them. */
export function deepLink(fileKey: string, nodeId: string): string {
  if (!isFileKey(fileKey)) {
    throw new LintError("invalid_input", `"${fileKey}" does not look like a Figma file key.`);
  }
  return `https://www.figma.com/design/${fileKey}?node-id=${encodeURIComponent(nodeId.replace(/:/g, "-"))}`;
}
