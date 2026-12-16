/**
 * Layer-name globs. `*` matches any characters except "/", `**` matches anything including "/",
 * and `?` matches one character except "/". Everything else is literal. Matching is case-sensitive.
 * Figma layer names often contain "/" to group things (Icon/Arrow), which is why "*" stops there.
 */
export function compileGlob(pattern: string): RegExp {
  let source = "";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i] as string;
    if (ch === "*") {
      if (pattern[i + 1] === "*") {
        source += ".*";
        i++;
      } else {
        source += "[^/]*";
      }
    } else if (ch === "?") {
      source += "[^/]";
    } else {
      source += ch.replace(/[.+^${}()|[\]\\/-]/g, "\\$&");
    }
  }
  return new RegExp(`^${source}$`, "s");
}

export function matchesAny(patterns: RegExp[], name: string): boolean {
  return patterns.some((re) => re.test(name));
}
