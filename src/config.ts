import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LintError } from "./errors.js";
import type { RuleLevel } from "./types.js";

export interface NumberOption {
  default: number;
  min?: number;
  max?: number;
  description: string;
}

/** What the config may mention: rule ids, and for each rule its numeric options. */
export type ConfigSchema = Record<string, Record<string, NumberOption>>;

export interface LintConfig {
  /** Level overrides by rule id. Rules not listed keep their default level. */
  rules: Record<string, RuleLevel>;
  /** Option overrides by rule id. */
  options: Record<string, Record<string, number>>;
  /** Layer-name globs. A matching layer and everything inside it is skipped. */
  ignore: string[];
}

export const CONFIG_FILE = ".figma-lint.json";

export const emptyConfig = (): LintConfig => ({ rules: {}, options: {}, ignore: [] });

const LEVELS: RuleLevel[] = ["off", "warn", "error"];
const TOP_LEVEL_KEYS = ["rules", "options", "ignore"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0] as number;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = row[j] as number;
      row[j] = Math.min((row[j] as number) + 1, (row[j - 1] as number) + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = temp;
    }
  }
  return row[b.length] as number;
}

function hint(name: string, candidates: string[]): string {
  const best = candidates
    .map((c) => ({ c, d: distance(name, c) }))
    .sort((x, y) => x.d - y.d)[0];
  return best && best.d <= 2 ? ` Did you mean "${best.c}"?` : ` Known: ${candidates.join(", ")}.`;
}

function fail(message: string): never {
  throw new LintError("invalid_config", message);
}

/** Validates a parsed config object against the known rules and options. */
export function validateConfig(value: unknown, schema: ConfigSchema): LintConfig {
  if (!isObject(value)) fail("The config must be a JSON object.");
  for (const key of Object.keys(value)) {
    if (!TOP_LEVEL_KEYS.includes(key)) fail(`Unknown config key "${key}".${hint(key, TOP_LEVEL_KEYS)}`);
  }
  const ruleIds = Object.keys(schema);
  const config = emptyConfig();

  const rules = value["rules"];
  if (rules !== undefined) {
    if (!isObject(rules)) fail('"rules" must be an object of rule id to "off", "warn" or "error".');
    for (const [id, level] of Object.entries(rules)) {
      if (!ruleIds.includes(id)) fail(`Unknown rule "${id}" in "rules".${hint(id, ruleIds)}`);
      if (typeof level !== "string" || !LEVELS.includes(level as RuleLevel)) {
        fail(`Rule "${id}" has the level ${JSON.stringify(level)}. Use "off", "warn" or "error".`);
      }
      config.rules[id] = level as RuleLevel;
    }
  }

  const options = value["options"];
  if (options !== undefined) {
    if (!isObject(options)) fail('"options" must be an object of rule id to its options.');
    for (const [id, given] of Object.entries(options)) {
      const known = schema[id];
      if (!known) fail(`Unknown rule "${id}" in "options".${hint(id, ruleIds)}`);
      if (!isObject(given)) fail(`The options of "${id}" must be an object.`);
      const names = Object.keys(known);
      if (names.length === 0 && Object.keys(given).length > 0) fail(`The rule "${id}" has no options.`);
      const target: Record<string, number> = {};
      for (const [name, number] of Object.entries(given)) {
        const spec = known[name];
        if (!spec) fail(`Unknown option "${name}" for "${id}".${hint(name, names)}`);
        if (typeof number !== "number" || !Number.isFinite(number)) {
          fail(`The option "${id}.${name}" must be a finite number, found ${JSON.stringify(number)}.`);
        }
        if (spec.min !== undefined && number < spec.min) fail(`The option "${id}.${name}" must be at least ${spec.min}, found ${number}.`);
        if (spec.max !== undefined && number > spec.max) fail(`The option "${id}.${name}" must be at most ${spec.max}, found ${number}.`);
        target[name] = number;
      }
      config.options[id] = target;
    }
  }

  const ignore = value["ignore"];
  if (ignore !== undefined) {
    if (!Array.isArray(ignore)) fail('"ignore" must be an array of layer-name globs.');
    ignore.forEach((pattern, i) => {
      if (typeof pattern !== "string" || pattern.trim() === "") fail(`"ignore"[${i}] must be a non-empty string.`);
      config.ignore.push(pattern);
    });
  }
  return config;
}

export function parseConfig(text: string, schema: ConfigSchema): LintConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new LintError("invalid_config", `The config is not valid JSON: ${(error as Error).message}`, { cause: error });
  }
  return validateConfig(parsed, schema);
}

/**
 * Loads the config. With an explicit path the file must exist. Without one, `.figma-lint.json` in `cwd`
 * is used when present, and the defaults otherwise.
 */
export function loadConfig(schema: ConfigSchema, options: { path?: string; cwd?: string } = {}): LintConfig {
  const cwd = options.cwd ?? process.cwd();
  const explicit = options.path !== undefined;
  const path = resolve(cwd, options.path ?? CONFIG_FILE);
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    if (!explicit && (error as NodeJS.ErrnoException).code === "ENOENT") return emptyConfig();
    throw new LintError("invalid_config", `Cannot read the config ${path}: ${(error as Error).message}`, { cause: error });
  }
  return parseConfig(text, schema);
}
