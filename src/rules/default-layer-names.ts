import type { Rule } from "../rule.js";

/** The base name Figma gives a new layer of each type. A number is appended: "Frame 12". */
const DEFAULT_BASES: Record<string, string[]> = {
  FRAME: ["Frame"],
  SECTION: ["Section"],
  GROUP: ["Group"],
  RECTANGLE: ["Rectangle"],
  ELLIPSE: ["Ellipse"],
  LINE: ["Line"],
  VECTOR: ["Vector"],
  REGULAR_POLYGON: ["Polygon"],
  STAR: ["Star"],
  COMPONENT: ["Component"],
  BOOLEAN_OPERATION: ["Union", "Subtract", "Intersect", "Exclude"],
};

export const defaultLayerNames: Rule = {
  id: "default-layer-names",
  severity: "warn",
  summary: "Layers that still carry the name Figma gave them",
  docs: [
    "Flags a layer whose name is the default for its type, such as a frame called \"Frame 12\" or a rectangle called \"Rectangle 3\".",
    "Names are how developers, design tokens and search find things. A file full of \"Frame 12\" cannot be navigated or handed off.",
    "Fix: rename the layer after what it is (\"Card\", \"Price row\"). Text layers are named after their content by Figma and are not checked.",
  ].join("\n"),
  options: {},
  check(visit, ctx) {
    const bases = DEFAULT_BASES[visit.node.type];
    if (!bases) return;
    const name = visit.node.name.trim();
    for (const base of bases) {
      if (name === base || new RegExp(`^${base} \\d+$`).test(name)) {
        ctx.report(visit, `${visit.node.type === "COMPONENT" ? "Component" : "Layer"} "${visit.node.name}" still has its default name. Name it after what it is.`);
        return;
      }
    }
  },
};
