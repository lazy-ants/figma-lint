import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { emptyConfig } from "../src/config.js";
import { lint } from "../src/engine.js";
import { parseFigmaFile } from "../src/input.js";

/** The README shows the output for this file, so its findings must not drift. */
test("the sample file in examples/ produces the findings the README shows", () => {
  const text = readFileSync(fileURLToPath(new URL("../examples/sample-file.json", import.meta.url)), "utf8");
  const { findings, stats } = lint(parseFigmaFile(text), emptyConfig());
  assert.deepEqual(
    findings.map((f) => `${f.rule}:${f.nodeName}`).sort(),
    [
      "default-layer-names:Frame 12",
      "hidden-layers:Old banner",
      "low-contrast:Pay now",
      "no-auto-layout:Frame 12",
      "off-grid-spacing:Summary",
      "raw-colors:Pay now",
      "tiny-text:Terms",
      "unstyled-text:Pay now",
    ],
  );
  assert.equal(stats.errors, 1);
  assert.equal(stats.warnings, 7);
});
