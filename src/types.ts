/**
 * The subset of the Figma REST API file model that the linter reads.
 * Property names follow the documented `GET /v1/files/:key` response.
 * Every property is optional unless the API always sends it.
 */

export interface FigmaColor {
  r: number;
  g: number;
  b: number;
  a?: number;
}

export interface VariableAlias {
  type: "VARIABLE_ALIAS";
  id: string;
}

export interface FigmaPaint {
  type: string;
  visible?: boolean;
  opacity?: number;
  color?: FigmaColor;
  blendMode?: string;
  boundVariables?: { color?: VariableAlias };
}

export interface FigmaTypeStyle {
  fontFamily?: string;
  fontWeight?: number;
  fontSize?: number;
  /** Only in `styleOverrideTable`: the paints of the characters that use the style. */
  fills?: FigmaPaint[];
}

export type BoundVariables = Record<string, VariableAlias | VariableAlias[] | undefined>;

export interface FigmaNode {
  id: string;
  name: string;
  type: string;
  visible?: boolean;
  opacity?: number;
  children?: FigmaNode[];
  fills?: FigmaPaint[];
  strokes?: FigmaPaint[];
  /** Style references by role: fill, stroke, text, effect, grid. */
  styles?: Record<string, string>;
  boundVariables?: BoundVariables;
  layoutMode?: string;
  layoutPositioning?: string;
  primaryAxisAlignItems?: string;
  itemSpacing?: number;
  counterAxisSpacing?: number;
  /** Only with `layoutWrap: "WRAP"`. */
  counterAxisAlignContent?: string;
  /** Only with `layoutMode: "GRID"`. */
  gridRowGap?: number;
  gridColumnGap?: number;
  gridRowCount?: number;
  gridColumnCount?: number;
  paddingLeft?: number;
  paddingRight?: number;
  paddingTop?: number;
  paddingBottom?: number;
  characters?: string;
  style?: FigmaTypeStyle;
  /** One style id per character; 0 is the default style. May be shorter than the text. */
  characterStyleOverrides?: number[];
  styleOverrideTable?: Record<string, FigmaTypeStyle>;
  /** Only on CANVAS (page) nodes. */
  backgroundColor?: FigmaColor;
}

export interface FigmaFile {
  name?: string;
  lastModified?: string;
  version?: string;
  document: FigmaNode;
}

export type Severity = "warn" | "error";
export type RuleLevel = Severity | "off";

export interface Finding {
  rule: string;
  severity: Severity;
  message: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  /** Names from the page down to the node itself. */
  path: string[];
  /** Deep link into Figma; only present when the file key is known. */
  link?: string;
}
