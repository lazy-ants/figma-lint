import type { FigmaNode } from "./types.js";

/** A node together with its place in the tree. Parents are linked, so no array is copied per node. */
export interface Visit {
  node: FigmaNode;
  parent: Visit | null;
  /** 0 for the document node. */
  depth: number;
  /** Position among its siblings. */
  index: number;
  /** True when this node or any ancestor has `visible: false`. */
  hidden: boolean;
}

/**
 * Visits every node in document order (parents before children, siblings in order).
 * The walk is iterative, so depth and width are limited by memory only.
 */
export function* walk(root: FigmaNode): Generator<Visit> {
  const stack: Visit[] = [{ node: root, parent: null, depth: 0, index: 0, hidden: root.visible === false }];
  while (stack.length > 0) {
    const visit = stack.pop() as Visit;
    yield visit;
    const children = visit.node.children;
    if (!children) continue;
    for (let i = children.length - 1; i >= 0; i--) {
      const child = children[i] as FigmaNode;
      stack.push({ node: child, parent: visit, depth: visit.depth + 1, index: i, hidden: visit.hidden || child.visible === false });
    }
  }
}

/** Names from the page down to the node itself. The document node is not part of the path. */
export function pathOf(visit: Visit): string[] {
  const names: string[] = [];
  for (let v: Visit | null = visit; v !== null; v = v.parent) {
    if (v.node.type !== "DOCUMENT") names.push(v.node.name);
  }
  return names.reverse();
}

/** The nearest CANVAS (page) ancestor, or the node itself when it is a page. */
export function pageOf(visit: Visit): FigmaNode | null {
  for (let v: Visit | null = visit; v !== null; v = v.parent) {
    if (v.node.type === "CANVAS") return v.node;
  }
  return null;
}

/** Ancestors from the parent up to the document. */
export function* ancestors(visit: Visit): Generator<Visit> {
  for (let v = visit.parent; v !== null; v = v.parent) yield v;
}
