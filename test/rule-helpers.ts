import { emptyConfig, type LintConfig } from "../src/config.js";
import { lint } from "../src/engine.js";
import type { Rule } from "../src/rule.js";
import type { FigmaNode } from "../src/types.js";
import { file, page } from "./helpers.js";

/** Lints the given nodes on one page with a single rule and returns the findings. */
export function run(rule: Rule, nodes: FigmaNode[], config: LintConfig = emptyConfig()) {
  return lint(file([page("Page", nodes)]), config, { rules: [rule] }).findings;
}

export function withOptions(rule: Rule, options: Record<string, number>): LintConfig {
  return { ...emptyConfig(), options: { [rule.id]: options } };
}
