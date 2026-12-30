import type { Rule } from "../rule.js";

const PROPS = ["itemSpacing", "counterAxisSpacing", "gridRowGap", "gridColumnGap", "paddingLeft", "paddingRight", "paddingTop", "paddingBottom"] as const;
const EPSILON = 0.001;

export const offGridSpacing: Rule = {
  id: "off-grid-spacing",
  severity: "warn",
  summary: "Gaps and padding that are not a multiple of the spacing base",
  docs: [
    "Flags auto layout frames whose gap or padding is not a multiple of `base` (default 4).",
    "A spacing scale keeps a design consistent and maps one to one to design tokens. Values like 13 or 22 are usually drift.",
    "Fix: use a value from your scale, or bind the property to a spacing variable (bound values are not checked).",
    "The gap is not checked when children are spread with Space between, because Figma computes it.",
  ].join("\n"),
  options: {
    base: { default: 4, min: 1, max: 64, description: "Spacing values must be a multiple of this." },
  },
  check(visit, ctx) {
    const { node } = visit;
    if (!node.layoutMode || node.layoutMode === "NONE") return;
    const base = ctx.options["base"] as number;
    const off: string[] = [];
    for (const prop of PROPS) {
      const value = node[prop];
      if (typeof value !== "number" || !Number.isFinite(value) || value === 0) continue;
      if (prop === "itemSpacing" && node.primaryAxisAlignItems === "SPACE_BETWEEN") continue;
      if (node.boundVariables?.[prop]) continue;
      const rest = Math.abs(value / base - Math.round(value / base)) * base;
      if (rest > EPSILON) off.push(`${prop} ${Number(value.toFixed(2))}`);
    }
    if (off.length > 0) ctx.report(visit, `"${node.name}" has spacing off the ${base}px grid: ${off.join(", ")}.`);
  },
};
