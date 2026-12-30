import type { Rule } from "../rule.js";
import { textParts } from "../text-parts.js";

export const tinyText: Rule = {
  id: "tiny-text",
  severity: "warn",
  summary: "Text smaller than the minimum readable size",
  docs: [
    "Flags a text layer whose font size is below `minSize` (12px by default), in all of the text or in a part of it.",
    "Small text is hard to read on most screens and fails for many users, even when its contrast is fine.",
    "Fix: raise the size, or lower `minSize` in the config if your product has a deliberate caption size.",
  ].join("\n"),
  options: {
    minSize: { default: 12, min: 1, max: 100, description: "Smallest allowed font size in px." },
  },
  check(visit, ctx) {
    const { node } = visit;
    if (node.type !== "TEXT") return;
    const min = ctx.options["minSize"] as number;
    let smallest: { size: number; partial: boolean } | undefined;
    for (const { fontSize: size, partial } of textParts(node)) {
      if (typeof size !== "number" || !Number.isFinite(size) || size >= min) continue;
      if (!smallest || size < smallest.size) smallest = { size, partial };
    }
    if (!smallest) return;
    ctx.report(visit, `Text "${node.name}" ${smallest.partial ? "has a part that is" : "is"} ${Number(smallest.size.toFixed(2))}px, below the minimum of ${min}px.`);
  },
};
