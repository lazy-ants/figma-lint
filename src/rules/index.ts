import type { ConfigSchema } from "../config.js";
import type { Rule } from "../rule.js";
import { defaultLayerNames } from "./default-layer-names.js";
import { duplicateComponentNames } from "./duplicate-component-names.js";
import { emptyFrames } from "./empty-frames.js";
import { hiddenLayers } from "./hidden-layers.js";
import { lowContrast } from "./low-contrast.js";
import { noAutoLayout } from "./no-auto-layout.js";
import { offGridSpacing } from "./off-grid-spacing.js";
import { rawColors } from "./raw-colors.js";
import { tinyText } from "./tiny-text.js";
import { unstyledText } from "./unstyled-text.js";

/** Every built-in rule, in the order findings of the same node are reported. */
export const allRules: Rule[] = [defaultLayerNames, noAutoLayout, offGridSpacing, rawColors, unstyledText, lowContrast, tinyText, hiddenLayers, emptyFrames, duplicateComponentNames];

export function ruleById(id: string): Rule | undefined {
  return allRules.find((rule) => rule.id === id);
}

/** What the config validator needs to know about the built-in rules. */
export function configSchema(rules: Rule[] = allRules): ConfigSchema {
  const schema: ConfigSchema = {};
  for (const rule of rules) schema[rule.id] = rule.options;
  return schema;
}
