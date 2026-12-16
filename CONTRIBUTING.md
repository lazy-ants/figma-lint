# Contributing

Thanks for helping. This tool is small on purpose: no runtime dependencies, strict types, and every rule backed by tests.

## Setup

```
git clone https://github.com/lazy-ants/figma-lint
cd figma-lint
npm ci
npm run typecheck && npm test && npm run build
```

You need Node 20 or newer. Adding a runtime dependency needs a strong reason; the MCP layer and the argument parsing are written against the platform on purpose.

## Adding a rule

1. Create `src/rules/<rule-id>.ts` exporting a `Rule` (see `src/rule.ts`). Give it an `id` in kebab-case, a default `severity`, a one-line `summary`, `docs` that say what it checks, why it matters and how to fix it, and `options` with defaults, `min` and `max`.
2. Report with `ctx.report(visit, message)`. The message names the layer and says what to do. Never put a secret or a whole file in a message.
3. Register it in `src/rules/index.ts`. The config validator, `rules`, `explain`, SARIF and the MCP tools pick it up from there.
4. Write `test/<rule-id>.test.ts`. Cover what is flagged, what is accepted, each option, boundaries (just below and just above a threshold), nested layers, hidden layers and the `@lint-ignore` marker. Use `run(rule, nodes, config)` from `test/rule-helpers.ts`.
5. If the rule does arithmetic, check it against reference values computed *outside* this code (a calculator, Python, a spec example). A test that repeats the implementation proves nothing.
6. Add it to the table in the README and to `CHANGELOG.md`.

A rule must stay silent when it cannot know the answer, for example a background that is a gradient. A false alarm costs more trust than a missed finding.

## Tests

- Tests use `node:test` and `tsx`. They must not touch the network. Figma's API is replaced with a fake `fetch`.
- Fixtures are hand-made in `test/helpers.ts` to follow the documented REST API shape. If you have a real file that behaves differently, a minimal fixture that reproduces it is the best bug report.
- A bug fix comes with a test that fails without it.
- `npm run typecheck` runs with `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`. Keep it clean.

## Pull requests

Keep them small and focused, one change per commit. Say what behaviour changes and how you checked it.
