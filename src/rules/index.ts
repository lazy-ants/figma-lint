import type { ConfigSchema } from "../config.js";
import type { Rule } from "../rule.js";

/** Every built-in rule, in the order findings of the same node are reported. */
export const allRules: Rule[] = [];

export function ruleById(id: string): Rule | undefined {
  return allRules.find((rule) => rule.id === id);
}

/** What the config validator needs to know about the built-in rules. */
export function configSchema(rules: Rule[] = allRules): ConfigSchema {
  const schema: ConfigSchema = {};
  for (const rule of rules) schema[rule.id] = rule.options;
  return schema;
}
