const MARKER = /@lint-ignore(?:[ \t]+([a-z0-9-]+(?:[ \t]*,[ \t]*[a-z0-9-]+)*))?/gi;

/**
 * Reads `@lint-ignore rule-a, rule-b` markers from a layer name. A marker without rule ids, or with
 * the id "all", ignores every rule. Unknown ids simply have no effect.
 */
export function parseIgnoreMarkers(name: string): { all: boolean; rules: string[] } {
  const result = { all: false, rules: [] as string[] };
  for (const match of name.matchAll(MARKER)) {
    const list = match[1];
    if (list === undefined) {
      result.all = true;
      continue;
    }
    for (const id of list.split(",").map((s) => s.trim().toLowerCase())) {
      if (id === "all") result.all = true;
      else result.rules.push(id);
    }
  }
  return result;
}

/** The layer name without its `@lint-ignore` markers, for comparing names. */
export function stripIgnoreMarkers(name: string): string {
  return name.replace(MARKER, "").replace(/\s+/g, " ").trim();
}
