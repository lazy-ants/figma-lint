import type { Rule } from "../rule.js";

export const unstyledText: Rule = {
  id: "unstyled-text",
  severity: "warn",
  summary: "Text that is not using a text style or typography variables",
  docs: [
    "Flags a text layer that has no text style and no variable bound to its font size or family.",
    "Text styles are the typography tokens of a design: changing a style should restyle every use.",
    "Fix: apply a text style, or bind the font properties to variables.",
  ].join("\n"),
  options: {},
  check(visit, ctx) {
    const { node } = visit;
    if (node.type !== "TEXT") return;
    if (typeof node.styles?.["text"] === "string" && node.styles["text"] !== "") return;
    if (node.boundVariables?.["fontSize"] || node.boundVariables?.["fontFamily"]) return;
    const style = node.style;
    const font = style?.fontSize !== undefined ? ` (${style.fontFamily ? `${style.fontFamily} ` : ""}${style.fontSize}px)` : "";
    ctx.report(visit, `Text "${node.name}"${font} has no text style. Apply one.`);
  },
};
