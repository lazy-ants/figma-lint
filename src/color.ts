/** An sRGB colour with channels in the range 0 to 1, the way the Figma API reports them. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Converts one sRGB channel (0 to 1) to linear light. */
export function linearize(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance, from 0 (black) to 1 (white). */
export function relativeLuminance(color: Rgb): number {
  return 0.2126 * linearize(color.r) + 0.7152 * linearize(color.g) + 0.0722 * linearize(color.b);
}

/** WCAG contrast ratio between two opaque colours, from 1 to 21. The order of the arguments does not matter. */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Composites `fg` at the given opacity over an opaque background.
 * This is the normal blend mode computed on gamma-encoded sRGB values, which is how design tools blend.
 */
export function blend(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  const a = clamp01(alpha);
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
  };
}

/** Formats a colour as #rrggbb, rounding each channel to 8 bits. */
export function toHex(color: Rgb): string {
  const part = (v: number): string => Math.round(clamp01(v) * 255).toString(16).padStart(2, "0");
  return `#${part(color.r)}${part(color.g)}${part(color.b)}`;
}

/**
 * Parses #rgb, #rgba, #rrggbb or #rrggbbaa (the leading # is optional).
 * Returns null when the text is not a colour.
 */
export function parseHex(text: string): { color: Rgb; alpha: number } | null {
  const match = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text.trim());
  if (!match) return null;
  let hex = match[1] as string;
  if (hex.length <= 4) hex = [...hex].map((c) => c + c).join("");
  const channel = (i: number): number => parseInt(hex.slice(i, i + 2), 16) / 255;
  return { color: { r: channel(0), g: channel(2), b: channel(4) }, alpha: hex.length === 8 ? channel(6) : 1 };
}
