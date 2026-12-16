import { type Rgb, blend, contrastRatio, toHex } from "../color.js";
import type { Rule } from "../rule.js";
import { ancestors } from "../traverse.js";
import type { Visit } from "../traverse.js";
import type { FigmaNode, FigmaPaint } from "../types.js";

/** WCAG large text: at least 24px, or at least 18.66px (14pt) when bold. */
export function isLargeText(fontSize: number, fontWeight: number): boolean {
  return fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
}

/** The top-most visible paint. Later entries in `fills` are drawn on top. */
function topPaint(paints: FigmaPaint[] | undefined): FigmaPaint | undefined {
  const visible = (paints ?? []).filter((p) => p.visible !== false);
  return visible[visible.length - 1];
}

function paintAlpha(paint: FigmaPaint): number {
  return (paint.color?.a ?? 1) * (paint.opacity ?? 1);
}

/** Layer opacity of the node and all its ancestors multiplied together. */
function inheritedOpacity(visit: Visit): number {
  let opacity = visit.node.opacity ?? 1;
  for (const a of ancestors(visit)) opacity *= a.node.opacity ?? 1;
  return opacity;
}

/**
 * The colour behind a text layer: the solid fills of its ancestors composited from the page background up.
 * Returns null when the background cannot be known, for example behind a gradient or an image.
 * Only ancestors are considered; shapes placed behind the text as siblings are not.
 */
export function backgroundOf(visit: Visit): Rgb | null {
  const layers: { color: Rgb; alpha: number }[] = [];
  let base: Rgb = { r: 1, g: 1, b: 1 };
  let opaque = false;
  for (const a of ancestors(visit)) {
    const node: FigmaNode = a.node;
    if (node.type === "CANVAS") {
      if (node.backgroundColor) base = { r: node.backgroundColor.r, g: node.backgroundColor.g, b: node.backgroundColor.b };
      break;
    }
    const paint = topPaint(node.fills);
    if (!paint) continue;
    if (paint.type !== "SOLID" || !paint.color) return null;
    const alpha = paintAlpha(paint) * (node.opacity ?? 1);
    if (alpha <= 0) continue;
    layers.push({ color: paint.color, alpha });
    if (alpha >= 1) {
      opaque = true;
      break;
    }
  }
  let result: Rgb = opaque ? (layers.pop() as { color: Rgb }).color : base;
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i] as { color: Rgb; alpha: number };
    result = blend(layer.color, layer.alpha, result);
  }
  return result;
}

export const lowContrast: Rule = {
  id: "low-contrast",
  severity: "error",
  summary: "Text whose colour does not contrast enough with its background (WCAG 2.x)",
  docs: [
    "Flags a text layer whose contrast ratio against its background is below `minRatio` (4.5 by default, the WCAG AA level for normal text).",
    "Large text (24px and up, or 18.66px and up when bold) only needs `minRatioLarge` (3 by default).",
    "The text colour is its top-most visible solid fill, including paint and layer opacity. The background is built from the solid fills of the ancestors, composited over the page background.",
    "Not checked: text over gradients and images, and shapes that sit behind the text as siblings instead of parents. The rule is silent when it cannot know the background.",
    "Fix: darken the text, lighten the background, or enlarge the text.",
  ].join("\n"),
  options: {
    minRatio: { default: 4.5, min: 1, max: 21, description: "Required ratio for normal text." },
    minRatioLarge: { default: 3, min: 1, max: 21, description: "Required ratio for large text." },
  },
  check(visit, ctx) {
    const { node } = visit;
    if (node.type !== "TEXT") return;
    if (node.characters !== undefined && node.characters.trim() === "") return;
    const paint = topPaint(node.fills);
    if (!paint || paint.type !== "SOLID" || !paint.color) return;
    const background = backgroundOf(visit);
    if (!background) return;
    const alpha = paintAlpha(paint) * inheritedOpacity(visit);
    const foreground = blend(paint.color, alpha, background);
    const fontSize = node.style?.fontSize ?? 16;
    const large = isLargeText(fontSize, node.style?.fontWeight ?? 400);
    const required = large ? (ctx.options["minRatioLarge"] as number) : (ctx.options["minRatio"] as number);
    const ratio = contrastRatio(foreground, background);
    if (ratio < required) {
      const shown = (Math.floor(ratio * 100) / 100).toFixed(2);
      ctx.report(
        visit,
        `Text "${node.name}" has contrast ${shown}:1 (${toHex(foreground)} on ${toHex(background)}); ${large ? "large text" : "text"} needs ${required}:1.`,
      );
    }
  },
};
