import type { Rule } from "../rule.js";

export const hiddenLayers: Rule = {
  id: "hidden-layers",
  severity: "warn",
  summary: "Layers that are hidden and probably forgotten",
  docs: [
    "Flags a layer that is switched off. Only the outermost hidden layer is reported, not everything inside it.",
    "Hidden layers are dead weight: they confuse handoff, inflate exports and often hide an old variant someone forgot to delete.",
    "Fix: delete the layer, or move it to a scratch page. A layer that is hidden on purpose can carry `@lint-ignore hidden-layers` in its name.",
  ].join("\n"),
  options: {},
  includeHidden: true,
  check(visit, ctx) {
    if (visit.node.visible !== false) return;
    if (visit.parent?.hidden) return;
    const inside = countDescendants(visit.node);
    ctx.report(visit, `"${visit.node.name}" is hidden${inside > 0 ? ` (with ${inside} layer${inside === 1 ? "" : "s"} inside)` : ""}. Delete it or move it off the design.`);
  },
};

function countDescendants(root: { children?: { children?: unknown[] }[] }): number {
  let count = 0;
  const stack: unknown[] = [...(root.children ?? [])];
  while (stack.length > 0) {
    const node = stack.pop() as { children?: unknown[] };
    count++;
    if (node.children) stack.push(...node.children);
  }
  return count;
}
