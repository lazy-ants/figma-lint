import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyConfig } from "../src/config.js";
import { lint } from "../src/engine.js";
import { backgroundOf, isLargeText, lowContrast as rule } from "../src/rules/low-contrast.js";
import { walk } from "../src/traverse.js";
import { file, frame, node, page, rect, rgb, solid, text } from "./helpers.js";
import { run, withOptions } from "./rule-helpers.js";

const t = (hex: string, extra: Record<string, unknown> = {}) => text("Label", { fills: [solid(hex)], ...extra } as never);

test("flags #777777 on white (4.48:1) at 16px", () => {
  const [f] = run(rule, [t("#777777")]);
  assert.match(f?.message ?? "", /contrast 4\.47:1 \(#777777 on #ffffff\); text needs 4\.5:1/);
});

test("accepts #767676 on white (4.54:1)", () => {
  assert.equal(run(rule, [t("#767676")]).length, 0);
});

test("accepts black on white and flags white on white", () => {
  assert.equal(run(rule, [t("#000000")]).length, 0);
  assert.equal(run(rule, [t("#ffffff")]).length, 1);
});

test("is an error by default", () => {
  assert.equal(run(rule, [t("#cccccc")])[0]?.severity, "error");
});

test("large text (24px) only needs 3:1: #808080 on white is 3.95:1", () => {
  assert.equal(run(rule, [t("#808080", { style: { fontSize: 24, fontWeight: 400 } })]).length, 0);
});

test("the same colour fails at 16px", () => {
  assert.equal(run(rule, [t("#808080", { style: { fontSize: 16, fontWeight: 400 } })]).length, 1);
});

test("large text still fails below 3:1: #999999 on white is 2.85:1", () => {
  const [f] = run(rule, [t("#999999", { style: { fontSize: 32, fontWeight: 400 } })]);
  assert.match(f?.message ?? "", /contrast 2\.84:1.*large text needs 3:1/);
});

test("bold text at 18.66px counts as large", () => {
  assert.equal(run(rule, [t("#808080", { style: { fontSize: 18.66, fontWeight: 700 } })]).length, 0);
  assert.equal(run(rule, [t("#808080", { style: { fontSize: 18.66, fontWeight: 400 } })]).length, 1);
  assert.equal(run(rule, [t("#808080", { style: { fontSize: 18, fontWeight: 700 } })]).length, 1);
});

test("isLargeText boundaries", () => {
  assert.equal(isLargeText(24, 400), true);
  assert.equal(isLargeText(23.99, 400), false);
  assert.equal(isLargeText(18.66, 700), true);
  assert.equal(isLargeText(18.65, 700), false);
  assert.equal(isLargeText(18.66, 699), false);
});

test("text with no type style is treated as 16px normal text", () => {
  const n = t("#808080");
  delete n.style;
  assert.equal(run(rule, [n]).length, 1);
});

test("white text on #1a73e8 passes at 4.505:1", () => {
  assert.equal(run(rule, [frame("Btn", { fills: [solid("#1a73e8")] }, [t("#ffffff")])]).length, 0);
});

test("the background comes from the nearest opaque ancestor", () => {
  const tree = frame("Outer", { fills: [solid("#000000")] }, [frame("Inner", { fills: [solid("#ffffff")] }, [t("#767676")])]);
  assert.equal(run(rule, [tree]).length, 0);
});

test("white text on a white inner frame inside a black frame fails", () => {
  const tree = frame("Outer", { fills: [solid("#000000")] }, [frame("Inner", { fills: [solid("#ffffff")] }, [t("#ffffff")])]);
  assert.equal(run(rule, [tree]).length, 1);
});

test("uses the page background when no ancestor paints", () => {
  const f = file([page("Dark", [frame("F", {}, [t("#222222")])], { backgroundColor: rgb("#111111") })]);
  const visits = [...walk(f.document)];
  const label = visits.find((v) => v.node.name === "Label");
  assert.ok(label);
  assert.deepEqual(backgroundOf(label), { r: 17 / 255, g: 17 / 255, b: 17 / 255 });
});

test("dark text on a dark page fails, light text passes", () => {
  const onDark = (hex: string) =>
    lint(file([page("Dark", [t(hex)], { backgroundColor: rgb("#111111") })]), emptyConfig(), { rules: [rule] }).findings.length;
  assert.equal(onDark("#222222"), 1);
  assert.equal(onDark("#eeeeee"), 0);
});

test("a translucent fill is composited over what is behind it", () => {
  const tree = frame("Veil", { fills: [solid("#000000", {}, 0.5)] }, [t("#000000")]);
  const f = file([page("P", [tree])]);
  const label = [...walk(f.document)].find((v) => v.node.name === "Label");
  assert.ok(label);
  assert.deepEqual(backgroundOf(label), { r: 0.5, g: 0.5, b: 0.5 });
});

test("black text on 50% black over white is 5.32:1 and passes", () => {
  assert.equal(run(rule, [frame("Veil", { fills: [solid("#000000", {}, 0.5)] }, [t("#000000")])]).length, 0);
});

test("white text on 50% black over white is 3.95:1 and fails", () => {
  assert.equal(run(rule, [frame("Veil", { fills: [solid("#000000", {}, 0.5)] }, [t("#ffffff")])]).length, 1);
});

test("paint opacity is part of the alpha", () => {
  assert.equal(run(rule, [frame("Veil", { fills: [solid("#000000", { opacity: 0.5 })] }, [t("#ffffff")])]).length, 1);
});

test("a translucent fill over a translucent fill over the page", () => {
  const tree = frame("A", { fills: [solid("#000000", {}, 0.5)] }, [frame("B", { fills: [solid("#000000", {}, 0.5)] }, [t("#ffffff")])]);
  const f = file([page("P", [tree])]);
  const label = [...walk(f.document)].find((v) => v.node.name === "Label");
  assert.ok(label);
  assert.deepEqual(backgroundOf(label), { r: 0.25, g: 0.25, b: 0.25 });
});

test("text alpha is blended over the background", () => {
  const [f] = run(rule, [t("#000000", { fills: [solid("#000000", {}, 0.4)] })]);
  assert.match(f?.message ?? "", /contrast 2\.84:1 \(#999999 on #ffffff\)/);
});

test("text alpha above the threshold passes: black at 90%", () => {
  assert.equal(run(rule, [text("Label", { fills: [solid("#000000", {}, 0.9)] })]).length, 0);
});

test("layer opacity of the text and its ancestors lowers the text alpha", () => {
  assert.equal(run(rule, [frame("Dim", { opacity: 0.4 }, [t("#000000")])]).length, 1);
  assert.equal(run(rule, [t("#000000", { opacity: 0.4 })]).length, 1);
  assert.equal(run(rule, [t("#000000", { opacity: 0.9 })]).length, 0);
});

test("the top-most visible fill decides the text colour", () => {
  const fills = [solid("#000000"), solid("#ffffff")];
  assert.equal(run(rule, [text("Label", { fills })]).length, 1);
  const hiddenTop = [solid("#000000"), solid("#ffffff", { visible: false })];
  assert.equal(run(rule, [text("Label", { fills: hiddenTop })]).length, 0);
});

test("hidden ancestor fills are ignored", () => {
  const tree = frame("F", { fills: [solid("#000000", { visible: false })] }, [t("#000000")]);
  assert.equal(run(rule, [tree]).length, 0);
});

test("text over a gradient or image is not judged", () => {
  for (const type of ["GRADIENT_LINEAR", "IMAGE"]) {
    assert.equal(run(rule, [frame("F", { fills: [{ type }] }, [t("#ffffff")])]).length, 0, type);
  }
});

test("a gradient inside an opaque parent still hides the real background", () => {
  const tree = frame("Outer", { fills: [solid("#ffffff")] }, [frame("Inner", { fills: [{ type: "GRADIENT_LINEAR" }] }, [t("#ffffff")])]);
  assert.equal(run(rule, [tree]).length, 0);
});

test("text with a gradient fill is not judged", () => {
  assert.equal(run(rule, [text("Label", { fills: [{ type: "GRADIENT_LINEAR" }] })]).length, 0);
});

test("text with no fill is not judged", () => {
  assert.equal(run(rule, [text("Label", { fills: [] })]).length, 0);
});

test("blank text is not judged", () => {
  assert.equal(run(rule, [t("#ffffff", { characters: "   " })]).length, 0);
});

test("minRatio can be set to AAA", () => {
  const config = withOptions(rule, { minRatio: 7 });
  assert.equal(run(rule, [t("#767676")], config).length, 1);
  assert.equal(run(rule, [t("#595959")], config).length, 0);
});

test("minRatioLarge can be raised", () => {
  const config = withOptions(rule, { minRatioLarge: 4.5 });
  assert.equal(run(rule, [t("#808080", { style: { fontSize: 24, fontWeight: 400 } })], config).length, 1);
});

test("a ratio just below the threshold is reported with a floor, never rounded up to it", () => {
  const [f] = run(rule, [t("#777777")]);
  assert.doesNotMatch(f?.message ?? "", /4\.48:1/);
});

test("ignores non-text layers", () => {
  assert.equal(run(rule, [rect("R", { fills: [solid("#ffffff")] })]).length, 0);
});

test("a fully transparent ancestor fill is skipped", () => {
  const tree = frame("Ghost", { fills: [solid("#000000", {}, 0)] }, [t("#000000")]);
  assert.equal(run(rule, [tree]).length, 0);
});

test("an INSTANCE ancestor with a fill is used as the background", () => {
  const tree = node("INSTANCE", "Card", { fills: [solid("#000000")] }, [t("#000000")]);
  assert.equal(run(rule, [tree]).length, 1);
});

/** Colours as printed in the finding, or null when the text passes. */
const colours = (tree: Parameters<typeof run>[1][number]): string | null => /\(.*? on .*?\)/.exec(run(rule, [tree])[0]?.message ?? "")?.[0] ?? null;

test("a translucent fill on top of an opaque one of the same layer tints it, not the page", () => {
  const fills = [solid("#000000"), solid("#ffffff", { opacity: 0.1 })];
  assert.equal(colours(frame("Dark card", { fills }, [t("#ffffff")])), null);
  assert.equal(colours(frame("Dark card", { fills }, [t("#000000")])), "(#000000 on #1a1a1a)");
});

test("stacked translucent fills of a text layer add up", () => {
  const half = solid("#000000", { opacity: 0.5 });
  assert.equal(colours(t("#000000", { fills: [half] })), "(#808080 on #ffffff)");
  assert.equal(colours(t("#000000", { fills: [half, half] })), null);
});

test("the opacity of an outer layer fades an opaque card together with its text", () => {
  // Black card with white text at 30% on a white page: the card turns light grey and the text stays white.
  const card = frame("Card", { fills: [solid("#000000")] }, [t("#ffffff")]);
  assert.equal(colours(frame("Disabled", { opacity: 0.3 }, [card])), "(#ffffff on #b3b3b3)");
});

test("the opacity of a filled layer does not count against its text twice", () => {
  // At 60% the card is #666666 and white text stays white: 5.74:1.
  assert.equal(colours(frame("Card", { opacity: 0.6, fills: [solid("#000000")] }, [t("#ffffff")])), null);
});

test("a gradient counts only when it shows through", () => {
  const gradient = { type: "GRADIENT_LINEAR" };
  const over = (fills: Parameters<typeof frame>[1]) => run(rule, [frame("F", fills, [t("#ffffff")])]).length;
  assert.equal(over({ fills: [gradient, solid("#ffffff")] }), 1, "covered by an opaque fill");
  assert.equal(over({ fills: [gradient, solid("#ffffff", { opacity: 0.5 })] }), 0, "under a translucent fill");
  assert.equal(over({ fills: [solid("#ffffff"), { ...gradient, opacity: 0 }] }), 1, "fully transparent");
});

test("a gradient behind a faded opaque card is not judged", () => {
  const card = frame("Card", { opacity: 0.5, fills: [solid("#ffffff")] }, [t("#ffffff")]);
  assert.equal(run(rule, [frame("Hero", { fills: [{ type: "GRADIENT_LINEAR" }] }, [card])]).length, 0);
});
