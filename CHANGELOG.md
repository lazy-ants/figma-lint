# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project follows [Semantic Versioning](https://semver.org/).

## [0.2.1] - 2027-01-02

### Fixed

- `off-grid-spacing` reported gaps that separate nothing. Figma keeps the gap of a frame with one child, so a button with only a label in it was flagged for a value nobody can see. A gap now counts only between two visible children in the flow, and a row or column gap of a grid only with two rows or columns.
- `off-grid-spacing` reported the space between wrapped rows also when Space between computes it.

## [0.2.0] - 2026-12-30

This version finds more than 0.1.0, so a check that passed before can fail. `--write-baseline` records what is already there.

### Added

- MCP server: requests in the revision 2026-07-28 form (version and client capabilities in `params._meta`), `server/discover`, `resultType` on results and error `-32022` for unsupported versions. The `initialize` flow is unchanged.
- `--baseline` and `--write-baseline`, to fail only on new findings.
- `--node <id>`, and `node` in the MCP tool `audit_figma_file`, to report on one layer and what is inside it.

### Fixed

- `low-contrast` used only the top fill of a layer, so a translucent tint over an opaque fill was judged as if the page showed through: white text on a near-black card was reported as 1.00:1. All fills are composited now.
- `low-contrast` applied the opacity of a layer to its text but not to an opaque card inside it, and counted it twice for text on the layer's own fill. Opacity now fades a layer together with its content, as Figma draws it.
- Polygons were not recognised, because the REST API calls them `REGULAR_POLYGON` and the rules looked for `POLYGON`. A layer named "Polygon 1" passed `default-layer-names`, and an icon with a polygon in it was reported by `no-auto-layout`.
- `off-grid-spacing` did not check the row and column gaps of a grid layout.
- `raw-colors` reported the dashed outline Figma draws around every component set, and the colours of shapes inside a boolean group, which are never drawn.
- `tiny-text` and `low-contrast` looked only at the main style of a text layer, so an 8px or nearly white part inside a normal text passed. Every part with its own size or colour is judged now, and the worst one is reported.

## [0.1.0] - 2026-12-16

First release.

### Added

- Ten rules: `low-contrast`, `default-layer-names`, `no-auto-layout`, `off-grid-spacing`, `raw-colors`, `unstyled-text`, `tiny-text`, `hidden-layers`, `empty-frames` and `duplicate-component-names`.
- WCAG 2.x contrast with text opacity and translucent ancestor backgrounds, checked against independently computed reference ratios.
- Command line: lint a saved file, stdin, a figma.com link or a file key. `rules`, `explain`, `--fail-on`, `--config`, `--file-key`.
- Output as a text table, JSON, Markdown and SARIF 2.1.0. Every finding links to the layer in Figma when the file key is known.
- `.figma-lint.json` with validation and suggestions for typos, layer-name globs, and `@lint-ignore` markers in layer names.
- Live download with `FIGMA_TOKEN`: the token goes to `api.figma.com` only, redirects are refused, errors never contain it, with a timeout, a size cap and `Retry-After` handling for 429.
- `figma-lint mcp`: a read-only MCP server over stdio, written against JSON-RPC 2.0 with no SDK. Tools: `audit_figma_file`, `explain_rule`, `check_contrast`.
- A library entry point for use in scripts.

### Known limits

- Tested on hand-made fixtures only; not yet run against live Figma files or live MCP clients.
- Contrast ignores shapes behind text that are siblings rather than parents, gradients and images.
