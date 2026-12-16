import type { NumberOption } from "./config.js";
import type { Visit } from "./traverse.js";
import type { FigmaFile, FigmaNode, Severity } from "./types.js";

export interface RuleContext {
  readonly file: FigmaFile;
  /** Options with the defaults and the config applied. */
  readonly options: Readonly<Record<string, number>>;
  /** Reports a finding on the node of `visit`, or on `node` when given (used by rules that run in `finish`). */
  report(visit: Visit, message: string): void;
  /** Per-run state for this rule. `init` runs once per lint run. */
  state<T>(init: () => T): T;
}

export interface Rule {
  id: string;
  /** The level when the config does not say otherwise. */
  severity: Severity;
  /** One line for lists and tables. */
  summary: string;
  /** What the rule checks, why it matters and how to fix a finding. */
  docs: string;
  options: Record<string, NumberOption>;
  /** Set to true for rules that must also see nodes inside hidden layers. */
  includeHidden?: boolean;
  /** Called for every visited node (hidden ones only when `includeHidden` is set). */
  check?(visit: Visit, ctx: RuleContext): void;
  /** Called once after the walk, for rules that compare nodes with each other. */
  finish?(ctx: RuleContext): void;
}

export type { FigmaNode };
