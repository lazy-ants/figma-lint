import { type Rgb, contrastRatio, toHex } from "../color.js";
import type { Rule } from "../rule.js";
import { textParts } from "../text-parts.js";
import { ancestors } from "../traverse.js";
import type { Visit } from "../traverse.js";
import type { FigmaPaint } from "../types.js";

/** WCAG large text: at least 24px, or at least 18.66px (14pt) when bold. */
export function isLargeText(fontSize: number, fontWeight: number): boolean {
  return fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
}

/** A colour with coverage: the channels are premultiplied by `a`, so stacked layers can simply be added up. */
interface Layer extends Rgb {
  a: number;
}

const CLEAR: Layer = { r: 0, g: 0, b: 0, a: 0 };

/** Puts `color` at `alpha` underneath what has been collected so far. */
function under(top: Layer, color: Rgb, alpha: number): Layer {
  const share = (1 - top.a) * alpha;
  return { r: top.r + color.r * share, g: top.g + color.g * share, b: top.b + color.b * share, a: top.a + share };
}

/**
 * Puts a node's fills underneath `top`. Later entries in `fills` are drawn on top, so the list is read backwards.
 * Returns null when a gradient or an image shows through, because its colour at the text is not known.
 */
function underFills(top: Layer, fills: FigmaPaint[] | undefined): Layer | null {
  let result = top;
  for (const paint of [...(fills ?? [])].reverse()) {
    if (result.a >= 1) break;
    if (paint.visible === false) continue;
    const alpha = Math.min(1, (paint.color?.a ?? 1) * (paint.opacity ?? 1));
    if (alpha <= 0) continue;
    if (paint.type !== "SOLID" || !paint.color) return null;
    result = under(result, paint.color, alpha);
  }
  return result;
}

function fade(layer: Layer, opacity = 1): Layer {
  return { r: layer.r * opacity, g: layer.g * opacity, b: layer.b * opacity, a: layer.a * opacity };
}

/**
 * The colour on screen of something drawn in the place of `visit`, over the page background.
 * Layer opacity fades a layer together with everything inside it, so it is applied after the layer's own fills.
 */
function onScreen(visit: Visit, drawn: Layer): Rgb | null {
  let layer = drawn;
  let page: Rgb = { r: 1, g: 1, b: 1 };
  for (const { node } of ancestors(visit)) {
    if (node.type === "CANVAS") {
      page = node.backgroundColor ?? page;
      break;
    }
    const filled = underFills(layer, node.fills);
    if (!filled) return null;
    layer = fade(filled, node.opacity);
  }
  const { r, g, b } = under(layer, page, 1);
  return { r, g, b };
}

/**
 * The colour behind a text layer: the solid fills of its ancestors composited over the page background.
 * Returns null when the background cannot be known, for example behind a gradient or an image.
 * Only ancestors are considered; shapes placed behind the text as siblings are not.
 */
export function backgroundOf(visit: Visit): Rgb | null {
  return onScreen(visit, CLEAR);
}

export const lowContrast: Rule = {
  id: "low-contrast",
  severity: "error",
  summary: "Text whose colour does not contrast enough with its background (WCAG 2.x)",
  docs: [
    "Flags a text layer whose contrast ratio against its background is below `minRatio` (4.5 by default, the WCAG AA level for normal text).",
    "Large text (24px and up, or 18.66px and up when bold) only needs `minRatioLarge` (3 by default).",
    "The text colour is built from its solid fills, including paint and layer opacity. The background is built from the solid fills of the ancestors, composited over the page background. A layer's opacity fades its content and its fill together.",
    "When parts of one text layer have their own colour or size, each part is judged and the worst one is reported.",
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
    const background = backgroundOf(visit);
    if (!background) return;
    let worst: { ratio: number; required: number; foreground: Rgb; large: boolean; partial: boolean } | undefined;
    for (const part of textParts(node)) {
      if (!part.fills?.some((paint) => paint.visible !== false)) continue;
      const glyph = underFills(CLEAR, part.fills);
      const foreground = glyph && onScreen(visit, fade(glyph, node.opacity));
      if (!foreground) continue;
      const large = isLargeText(part.fontSize ?? 16, part.fontWeight ?? 400);
      const required = ctx.options[large ? "minRatioLarge" : "minRatio"] as number;
      const ratio = contrastRatio(foreground, background);
      if (ratio < required && (!worst || ratio / required < worst.ratio / worst.required)) worst = { ratio, required, foreground, large, partial: part.partial };
    }
    if (!worst) return;
    const shown = (Math.floor(worst.ratio * 100) / 100).toFixed(2);
    ctx.report(
      visit,
      `Text "${node.name}" has ${worst.partial ? "a part with " : ""}contrast ${shown}:1 (${toHex(worst.foreground)} on ${toHex(background)}); ${worst.large ? "large text" : "text"} needs ${worst.required}:1.`,
    );
  },
};
