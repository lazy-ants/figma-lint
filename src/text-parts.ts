import type { FigmaNode, FigmaPaint } from "./types.js";

/** Characters of a text layer that share one look. */
export interface TextPart {
  fontSize?: number;
  fontWeight?: number;
  fills?: FigmaPaint[];
  /** True when other visible characters of the layer look different. */
  partial: boolean;
}

/**
 * The looks used in a text layer. `style` and `fills` describe the default one. `characterStyleOverrides` gives a
 * style id per character (0, or nothing at the end of the text, is the default), and `styleOverrideTable` says what
 * that style changes. Looks that only cover white space are left out, as they show nothing.
 */
export function textParts(node: FigmaNode): TextPart[] {
  const base = { ...node.style, fills: node.fills };
  const table = node.styleOverrideTable ?? {};
  const ids = Array.isArray(node.characterStyleOverrides) ? node.characterStyleOverrides : [];
  const used = new Set<number>();
  const characters = node.characters ?? "";
  for (let i = 0; i < characters.length; i++) {
    if ((characters[i] as string).trim() !== "") used.add(ids[i] ?? 0);
  }
  if (used.size === 0) used.add(0);
  const looks = [...used].sort((a, b) => a - b).map((id) => ({ ...base, ...(id === 0 ? {} : table[id]) }));
  return looks.map(({ fontSize, fontWeight, fills }) => ({
    ...(fontSize === undefined ? {} : { fontSize }),
    ...(fontWeight === undefined ? {} : { fontWeight }),
    ...(fills === undefined ? {} : { fills }),
    partial: looks.length > 1,
  }));
}
