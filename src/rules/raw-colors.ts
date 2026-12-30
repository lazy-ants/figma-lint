import type { FigmaNode, FigmaPaint } from "../types.js";
import type { Rule } from "../rule.js";
import { ancestors } from "../traverse.js";

function hasStyle(node: FigmaNode, roles: string[]): boolean {
  return roles.some((role) => typeof node.styles?.[role] === "string" && node.styles[role] !== "");
}

/** Visible solid paints that are neither bound to a variable nor covered by a style. */
function rawPaints(paints: FigmaPaint[] | undefined): number {
  return (paints ?? []).filter((p) => p.type === "SOLID" && p.visible !== false && !p.boundVariables?.color).length;
}

export const rawColors: Rule = {
  id: "raw-colors",
  severity: "warn",
  summary: "Fills and strokes with a hard-coded colour instead of a style or variable",
  docs: [
    "Flags a layer with a visible solid fill or stroke that uses neither a colour style nor a colour variable.",
    "Hard-coded colours do not follow theme changes and cannot be mapped to design tokens.",
    "Fix: apply a colour style or bind the paint to a colour variable. Gradients and images are not checked.",
    "Also not checked: the outline of a component set, which Figma adds itself, and shapes inside a boolean group, whose own colours are never drawn.",
  ].join("\n"),
  options: {},
  check(visit, ctx) {
    const { node } = visit;
    if (node.type === "DOCUMENT" || node.type === "CANVAS") return;
    // A boolean group is painted with its own fill and stroke; those of the shapes inside it are never drawn.
    for (const { node: parent } of ancestors(visit)) if (parent.type === "BOOLEAN_OPERATION") return;
    const where: string[] = [];
    if (!hasStyle(node, ["fill", "fills"]) && rawPaints(node.fills) > 0) where.push("fill");
    // Figma draws a dashed outline around every component set. It belongs to the editor, not to the design.
    if (node.type !== "COMPONENT_SET" && !hasStyle(node, ["stroke", "strokes"]) && rawPaints(node.strokes) > 0) where.push("stroke");
    if (where.length > 0) ctx.report(visit, `"${node.name}" has a hard-coded ${where.join(" and ")} colour. Use a style or a variable.`);
  },
};
