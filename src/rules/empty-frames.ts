import type { Rule } from "../rule.js";

export const emptyFrames: Rule = {
  id: "empty-frames",
  severity: "warn",
  summary: "Frames with no content and nothing painted",
  docs: [
    "Flags a frame that has no children, no visible fill and no visible stroke. It draws nothing.",
    "Empty frames are leftovers from experiments. They add noise to the layer tree and to exports.",
    "Fix: delete the frame. A spacer or placeholder that is deliberate should be filled, or carry `@lint-ignore empty-frames` in its name.",
  ].join("\n"),
  options: {},
  check(visit, ctx) {
    const { node } = visit;
    if (node.type !== "FRAME") return;
    if ((node.children?.length ?? 0) > 0) return;
    const paints = [...(node.fills ?? []), ...(node.strokes ?? [])];
    if (paints.some((p) => p.visible !== false)) return;
    ctx.report(visit, `Frame "${node.name}" is empty and paints nothing. Delete it.`);
  },
};
