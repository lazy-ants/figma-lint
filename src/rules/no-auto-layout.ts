import type { Rule } from "../rule.js";

/** Shape layers. A frame holding only these is an icon or an illustration, not a layout. */
const SHAPES = new Set(["VECTOR", "BOOLEAN_OPERATION", "RECTANGLE", "ELLIPSE", "LINE", "STAR", "REGULAR_POLYGON"]);

export const noAutoLayout: Rule = {
  id: "no-auto-layout",
  severity: "warn",
  summary: "Frames with several children placed by hand instead of auto layout",
  docs: [
    "Flags a frame or component that has `minChildren` or more visible children and no auto layout.",
    "Hand-placed children do not respond to content or size changes, and developers cannot read spacing from them.",
    "Fix: turn on auto layout (Shift+A) and set the gap and padding. Frames that only hold shapes (icons, illustrations) are skipped.",
  ].join("\n"),
  options: {
    minChildren: { default: 2, min: 1, max: 1000, description: "Fewest visible children for a frame to be checked." },
  },
  check(visit, ctx) {
    const { node } = visit;
    if (node.type !== "FRAME" && node.type !== "COMPONENT") return;
    if (node.layoutMode && node.layoutMode !== "NONE") return;
    const children = (node.children ?? []).filter((child) => child.visible !== false);
    if (children.length < (ctx.options["minChildren"] as number)) return;
    if (children.every((child) => SHAPES.has(child.type))) return;
    ctx.report(visit, `${node.type === "COMPONENT" ? "Component" : "Frame"} "${node.name}" places ${children.length} children by hand. Use auto layout.`);
  },
};
