# figma-lint

[![CI](https://github.com/lazy-ants/figma-lint/actions/workflows/ci.yml/badge.svg)](https://github.com/lazy-ants/figma-lint/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A design-quality linter for Figma files. It reads a file through the Figma REST API and reports what a careful reviewer would catch: layers still named `Frame 12`, frames placed by hand instead of auto layout, spacing off the grid, hard-coded colours, unstyled text, text that fails WCAG contrast. Every finding links straight to the layer in Figma.

It runs as a **command line tool** (for CI and for designers who like terminals) and as a **read-only MCP server**, so an AI assistant can audit a file and explain the problems. It has no runtime dependencies and needs Node 20 or newer.

```
$ FIGMA_TOKEN=... npx github:lazy-ants/figma-lint https://www.figma.com/design/<file key>/<name>
```

```
error  low-contrast         Checkout / Frame 12 / Pay now
                            Text "Pay now" has contrast 1.60:1 (#cccccc on #ffffff); text needs 4.5:1.
                            https://www.figma.com/design/<file key>?node-id=1-3
warn   default-layer-names  Checkout / Frame 12
                            Layer "Frame 12" still has its default name. Name it after what it is.
                            https://www.figma.com/design/<file key>?node-id=1-2
warn   no-auto-layout       Checkout / Frame 12
                            Frame "Frame 12" places 2 children by hand. Use auto layout.
                            ...
1 error, 7 warnings in 8 layers.
```

That output comes from [`examples/sample-file.json`](examples/sample-file.json), which you can run without a token:

```
git clone https://github.com/lazy-ants/figma-lint && cd figma-lint
npm ci && npm run build
node dist/bin.js examples/sample-file.json
```

## Install

It is not on the npm registry yet. Install it from GitHub; the package builds itself on install:

```
npm install --save-dev github:lazy-ants/figma-lint
npx github:lazy-ants/figma-lint --help
```

The examples below write `figma-lint` for short. You need a Figma [personal access token](https://help.figma.com/hc/en-us/articles/8085703771159-Manage-personal-access-tokens) with the read-only `file_content:read` scope.

## Use it

```
figma-lint <figma link | file key>   Download the file and lint it (needs FIGMA_TOKEN)
figma-lint <file.json | ->           Lint a saved response of GET /v1/files/:key, or stdin
figma-lint rules                     List the rules
figma-lint explain <rule>            What a rule checks, how to fix it, its options
figma-lint mcp                       Run as an MCP server over stdio
```

| Option | Meaning |
| --- | --- |
| `--json`, `--markdown`, `--sarif` | Machine-readable output. The default is a plain text table. |
| `--fail-on error\|warn\|never` | Exit with 1 at this level or above. Default `error`. |
| `--baseline <path>` | Report only findings that are not in the baseline file. |
| `--write-baseline <path>` | Record the current findings and exit 0. |
| `--config <path>` | Config file. Default `.figma-lint.json` in the current directory, if it exists. |
| `--node <id>` | Report only on this layer and what is inside it. |
| `--file-key <key>` | Add links to Figma when linting a saved file. |

Exit codes: `0` clean, `1` findings at or above `--fail-on`, `2` usage, input or API error.

The token is read from the `FIGMA_TOKEN` environment variable only, never from an argument, so it stays out of shell history and process lists. It is sent to `api.figma.com` and nowhere else, redirects are refused, and it is removed from every error message.

### One screen instead of the whole file

Copy a link to the layer in Figma and pass its `node-id` (`12-34`, or `12:34` as the API writes it):

```
figma-lint <file> --node 12-34
```

The rest of the file is still read, so a background, an ignore marker or a component name outside the layer keeps counting. A component whose name is already used elsewhere is reported on the later one in the file, which may be outside the layer. An id that is not in the file is an error, not a clean result.

### In CI

```yaml
- run: npx github:lazy-ants/figma-lint "$FIGMA_FILE_URL" --markdown --fail-on error >> "$GITHUB_STEP_SUMMARY"
  env:
    FIGMA_TOKEN: ${{ secrets.FIGMA_TOKEN }}
    FIGMA_FILE_URL: https://www.figma.com/design/<file key>/<name>
```

### Adopting it on an existing file

A file that has been in use for a while will have many findings. Record them once, commit the file, and let the check fail only on new ones:

```
figma-lint <file> --write-baseline figma-lint.baseline.json
figma-lint <file> --baseline figma-lint.baseline.json
```

A finding is identified by its rule and node id, so renaming or moving a layer does not bring it back. The flip side: a recorded layer stays hidden for that rule even if it gets worse, for example a lower contrast ratio. The number of hidden findings is printed on stderr. Write the baseline again after fixing things, so they cannot slip back. The baseline applies to the command line, not to the MCP server.

## Rules

| Rule | Default | What it flags |
| --- | --- | --- |
| `low-contrast` | error | Text below WCAG 2.x contrast: 4.5:1, or 3:1 for large text. Accounts for stacked fills, layer opacity and translucent backgrounds. |
| `default-layer-names` | warn | Layers still named `Frame 12`, `Rectangle 3`, `Group 5` and so on. |
| `no-auto-layout` | warn | Frames with two or more children and no auto layout. |
| `off-grid-spacing` | warn | Gap or padding that is not a multiple of 4. A gap with nothing to separate is not checked. |
| `raw-colors` | warn | Solid fills and strokes with no colour style and no variable. |
| `unstyled-text` | warn | Text with no text style and no typography variable. |
| `tiny-text` | warn | Text below 12px. |
| `hidden-layers` | warn | Layers switched off. Only the outermost hidden layer is reported. |
| `empty-frames` | warn | Frames with no children that paint nothing. |
| `duplicate-component-names` | warn | Two components or component sets with the same name. |

`figma-lint explain <rule>` prints the details. Contrast uses the WCAG 2.x formula and is checked against reference values computed independently of this code. Ratios are shown truncated, not rounded, to two decimals: a real ratio of 4.478 prints as 4.47, so a value just under a threshold never rounds up into a pass.

## Configure

`.figma-lint.json`:

```json
{
  "rules": { "hidden-layers": "off", "tiny-text": "error" },
  "options": { "off-grid-spacing": { "base": 8 }, "tiny-text": { "minSize": 11 } },
  "ignore": ["Icon/**", "Legacy *"]
}
```

Unknown rules, options and keys are errors with a suggestion ("Did you mean `tiny-text`?"), so a typo cannot silently disable a check. `ignore` takes layer-name globs: `*` stops at `/`, `**` does not. A matching layer and everything inside it is skipped.

To silence a rule for one layer, put a marker in its name:

```
Promo banner @lint-ignore low-contrast, tiny-text
Legacy header @lint-ignore
```

The marker covers the layer and its children. Without rule ids it covers every rule.

## MCP server

`figma-lint mcp` speaks the [Model Context Protocol](https://modelcontextprotocol.io) over stdio. Add it to any MCP client that can start a stdio server:

```json
{
  "mcpServers": {
    "figma-lint": {
      "command": "npx",
      "args": ["-y", "github:lazy-ants/figma-lint", "mcp"],
      "env": { "FIGMA_TOKEN": "<your token>" }
    }
  }
}
```

| Tool | What it does |
| --- | --- |
| `audit_figma_file` | Download a file by link or key and return a Markdown report with a link per finding. `node` limits it to one layer, `max_findings` limits the list (errors first). |
| `explain_rule` | Explain a rule, or list all rules. |
| `check_contrast` | WCAG ratio for two hex colours, with AA/AAA verdicts. Needs no token. |

### Protocol versions

The server answers in two forms, chosen per request:

- **Revision 2026-07-28 form.** A request that names its version in `params._meta` (`io.modelcontextprotocol/protocolVersion`, with `io.modelcontextprotocol/clientCapabilities`) is served without any handshake. `server/discover` returns the supported versions, the `tools` capability and the server identity (in `_meta`). `tools/list` and `tools/call` results carry `resultType: "complete"`. An unsupported version gets error `-32022` with the supported and requested versions.
- **Earlier versions (2025-06-18, 2025-03-26, 2024-11-05).** The `initialize` and `notifications/initialized` flow works as before. A client that probes with `server/discover` first receives an error and falls back to `initialize`.

What was checked: the 2026-07-28 behaviour above follows the official specification pages on versioning, the stdio transport, tools and the schema, which were read for this change. What was not checked:

- No live MCP client has been used, in either form.
- The result of `ping` in the 2026-07-28 form was not found in the pages that were read, so `ping` still returns an empty object in both forms.
- Whether `notifications/initialized` exists in the 2026-07-28 form is not stated on the pages that were read. The server ignores notifications, as before.
- `2025-11-25` is not in the list of versions accepted through `initialize`, because that version was not read; clients that name it fall back to the newest listed version.

All tools are read-only and marked so. The server never writes to Figma. Layer names come from the file, so the report tells the model to treat them as data, and Markdown in names is escaped. A person who can edit a file can still put misleading text in it, so review what an assistant does after reading an untrusted file.

## As a library

```ts
import { lint, loadConfig, configSchema, parseFigmaFile, formatMarkdown } from "@lazy-ants/figma-lint"; // the package name once installed

const file = parseFigmaFile(await readFile("file.json", "utf8"));
const result = lint(file, loadConfig(configSchema()), { fileKey: "<file key>" });
console.log(formatMarkdown(result, { fileName: file.name }));
```

## Limits

Please read these before you rely on it.

- **Tested on hand-made fixtures only.** The 670+ tests use files written by hand to follow the documented shape of the REST API response. The tool has **not** been run against a live Figma file, and the MCP server has **not** been tried with a live MCP client. The MCP protocol layer is tested with simulated messages and a real child process over stdio. If a real file or client behaves differently, please open an issue with the details.
- **Contrast looks at ancestors only.** The background is built from the solid fills of a text layer's parents, over the page background. A rectangle placed *behind* the text as a sibling is not seen, and text over a gradient or image is not judged. The rule stays silent when it cannot know the background, so a clean result is not proof of accessibility.
- **Parts of a text layer** with their own size or colour are judged by `tiny-text` and `low-contrast`. `raw-colors` and `unstyled-text` look at the main style of the layer only, because the API does not say which shared style a part uses.
- **Blending is done on sRGB values**, the way design tools do it. Blend modes other than normal, and effects such as shadows, are ignored.
- **Styles and variables are checked by reference, not by value.** A layer with a style or a bound variable counts as tokenised. The tool does not check that the style is the right one, or that it still exists in the library.
- **Instances are checked as they appear in the response.** Overrides that the API does not send are not seen.
- **It reads the whole file in memory.** Files over 200 MB are refused. The walk is iterative, so deep trees are fine.
- The node-id inside a link is ignored: the whole file is linted unless you pass `--node`. The whole file is downloaded either way.
- Figma can change the REST API. Fields this tool reads are optional in the model, and a missing field means "not checked", not "failed".

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

MIT © Lazy Ants
