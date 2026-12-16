import type { Rule } from "../rule.js";

export const tinyText: Rule = {
  id: "tiny-text",
  severity: "warn",
  summary: "Text smaller than the minimum readable size",
  docs: [
    "Flags a text layer whose font size is below `minSize` (12px by default).",
    "Small text is hard to read on most screens and fails for many users, even when its contrast is fine.",
    "Fix: raise the size, or lower `minSize` in the config if your product has a deliberate caption size.",
  ].join("\n"),
  options: {
    minSize: { default: 12, min: 1, max: 100, description: "Smallest allowed font size in px." },
  },
  check(visit, ctx) {
    const { node } = visit;
    if (node.type !== "TEXT") return;
    const size = node.style?.fontSize;
    if (typeof size !== "number" || !Number.isFinite(size)) return;
    const min = ctx.options["minSize"] as number;
    if (size < min) ctx.report(visit, `Text "${node.name}" is ${Number(size.toFixed(2))}px, below the minimum of ${min}px.`);
  },
};
