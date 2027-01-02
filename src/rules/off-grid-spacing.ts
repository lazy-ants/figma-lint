import type { Rule } from "../rule.js";
import type { FigmaNode } from "../types.js";

const PROPS = ["itemSpacing", "counterAxisSpacing", "gridRowGap", "gridColumnGap", "paddingLeft", "paddingRight", "paddingTop", "paddingBottom"] as const;
const EPSILON = 0.001;

/** False for a gap that separates nothing, or that Figma computes. Figma keeps its value, but nobody sees or chose it. */
function isDrawn(prop: (typeof PROPS)[number], node: FigmaNode): boolean {
  switch (prop) {
    case "itemSpacing":
      return node.primaryAxisAlignItems !== "SPACE_BETWEEN" && hasSeveralInFlow(node);
    case "counterAxisSpacing":
      return node.counterAxisAlignContent !== "SPACE_BETWEEN" && hasSeveralInFlow(node);
    // An empty track of a grid still takes its place, so the tracks count here and not the children.
    case "gridRowGap":
      return node.gridRowCount !== 1;
    case "gridColumnGap":
      return node.gridColumnCount !== 1;
    default:
      return true;
  }
}

/** Hidden children and those with an absolute position take no place in the layout. */
function hasSeveralInFlow(node: FigmaNode): boolean {
  return (node.children ?? []).filter((child) => child.visible !== false && child.layoutPositioning !== "ABSOLUTE").length > 1;
}

export const offGridSpacing: Rule = {
  id: "off-grid-spacing",
  severity: "warn",
  summary: "Gaps and padding that are not a multiple of the spacing base",
  docs: [
    "Flags auto layout frames whose gap or padding is not a multiple of `base` (default 4).",
    "A spacing scale keeps a design consistent and maps one to one to design tokens. Values like 13 or 22 are usually drift.",
    "Fix: use a value from your scale, or bind the property to a spacing variable (bound values are not checked).",
    "A gap is not checked when Figma computes it (Space between), or when there is nothing to separate: fewer than two visible children in the flow, or a grid with a single row or column.",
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
      if (!isDrawn(prop, node)) continue;
      if (node.boundVariables?.[prop]) continue;
      const rest = Math.abs(value / base - Math.round(value / base)) * base;
      if (rest > EPSILON) off.push(`${prop} ${Number(value.toFixed(2))}`);
    }
    if (off.length > 0) ctx.report(visit, `"${node.name}" has spacing off the ${base}px grid: ${off.join(", ")}.`);
  },
};
