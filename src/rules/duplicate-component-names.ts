import { stripIgnoreMarkers } from "../markers.js";
import type { Rule } from "../rule.js";
import { pathOf } from "../traverse.js";
import type { Visit } from "../traverse.js";

export const duplicateComponentNames: Rule = {
  id: "duplicate-component-names",
  severity: "warn",
  summary: "Two components or component sets share a name",
  docs: [
    "Flags a component or component set whose name (case-insensitive) is already used by another one in the file.",
    "Components are looked up by name in the assets panel, in search and in code mappings. Two \"Button\" components make every one of those ambiguous.",
    "Variants inside a component set are not compared with each other, because they are meant to share a name pattern.",
    "Fix: rename one of them, or merge them into one component set with variants.",
  ].join("\n"),
  options: {},
  check(visit, ctx) {
    const { node } = visit;
    if (node.type !== "COMPONENT" && node.type !== "COMPONENT_SET") return;
    if (visit.parent?.node.type === "COMPONENT_SET") return;
    const seen = ctx.state(() => new Map<string, Visit[]>());
    const key = stripIgnoreMarkers(node.name).toLowerCase();
    const list = seen.get(key);
    if (list) list.push(visit);
    else seen.set(key, [visit]);
  },
  finish(ctx) {
    const seen = ctx.state(() => new Map<string, Visit[]>());
    for (const visits of seen.values()) {
      const [first, ...rest] = visits;
      if (!first || rest.length === 0) continue;
      for (const visit of rest) {
        ctx.report(visit, `${visit.node.type === "COMPONENT_SET" ? "Component set" : "Component"} "${visit.node.name}" has the same name as ${pathOf(first).join(" / ")}.`);
      }
    }
  },
};
