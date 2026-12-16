import type { FigmaColor, FigmaFile, FigmaNode, FigmaPaint } from "../src/types.js";

/** Hand-made fixtures that follow the documented shape of the REST API response. */

let counter = 0;
export function resetIds(): void {
  counter = 0;
}
function nextId(): string {
  counter += 1;
  return `1:${counter}`;
}

export function rgb(hex: string, a = 1): FigmaColor {
  const h = hex.replace("#", "");
  return { r: parseInt(h.slice(0, 2), 16) / 255, g: parseInt(h.slice(2, 4), 16) / 255, b: parseInt(h.slice(4, 6), 16) / 255, a };
}

export function solid(hex: string, extra: Partial<FigmaPaint> = {}, a = 1): FigmaPaint {
  return { type: "SOLID", color: rgb(hex, a), ...extra };
}

type Props = Partial<Omit<FigmaNode, "id" | "name" | "type" | "children">> & { id?: string };

export function node(type: string, name: string, props: Props = {}, children?: FigmaNode[]): FigmaNode {
  const { id, ...rest } = props;
  const n: FigmaNode = { id: id ?? nextId(), name, type, ...rest };
  if (children) n.children = children;
  return n;
}

export const frame = (name: string, props: Props = {}, children: FigmaNode[] = []): FigmaNode => node("FRAME", name, props, children);
export const group = (name: string, props: Props = {}, children: FigmaNode[] = []): FigmaNode => node("GROUP", name, props, children);
export const ellipse = (name: string, props: Props = {}): FigmaNode => node("ELLIPSE", name, props);
export const rect = (name: string, props: Props = {}): FigmaNode => node("RECTANGLE", name, props);
export const text = (name: string, props: Props = {}): FigmaNode =>
  node("TEXT", name, { characters: name, style: { fontSize: 16, fontWeight: 400 }, fills: [solid("#000000")], ...props });
export const component = (name: string, props: Props = {}, children: FigmaNode[] = []): FigmaNode => node("COMPONENT", name, props, children);
export const page = (name: string, children: FigmaNode[] = [], props: Props = {}): FigmaNode => node("CANVAS", name, { backgroundColor: rgb("#ffffff"), ...props }, children);

export function file(pages: FigmaNode[], name = "Fixture"): FigmaFile {
  return { name, lastModified: "2026-01-01T00:00:00Z", version: "1", document: node("DOCUMENT", "Document", { id: "0:0" }, pages) };
}
