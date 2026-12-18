# chore: mermaid 13 (#3890)

## Goal

Move every workspace that declares mermaid to `^13.0.0` in one change, so the monorepo never carries 12 and 13 side by side: `@mulmoclaude/markdown-utils` (peer + dev), `@mulmoclaude/markdown-plugin` (dependency), `mulmoclaude` (dev).

This is the first step of receptron/mulmoterminal#4144: the shared packages and MulmoClaude go to 13 before MulmoTerminal does, so the Canvas, MulmoTerminal's Markdown preview and its PDF export all render with one version.

## Decisions

- One PR for all three workspaces.
- `markdown-utils` peer range is `^13.0.0` only (not `^12 || ^13`).
- **Adopt mermaid 13's own appearance.** `mermaidRender.ts` no longer passes `theme` / `layout` / `look`.

## Why the appearance pin was dropped rather than carried over

Rendered all eight diagram types (flowchart, sequence, class, state, er, gantt, pie, mindmap) plus a deliberately broken one, in headless Chromium, with 12.4.1 and 13.0.0 side by side:

- 13 with the old pin (`theme: "default", layout: "dagre", look: "classic"`) does not look like 12: new colour palette, right-angled flowchart edges, grey gantt bars.
- `theme: "classic"` plus `flowchart.curve: "basis"` gets closer, but edge labels sit in boxes and gantt bars stay pale. 13's layout code fixes `routing: "stepped"`, so no option reproduces 12's look exactly.
- Given that, 13's default look was chosen deliberately over a partial imitation of 12.

Every type renders in 13 with only `startOnLoad: false, securityLevel: "strict"`, the broken diagram reports a parse error, and there are no console errors or failed requests. 12 drew its own "Syntax error" graphic into the page body on a parse error; 13 does not.

## Test

`packages/mulmoclaude/test/utils/markdown/test_mermaidAppearancePin.ts` used to require the three pin keys. It now requires their absence, so re-pinning a look is a visible change. It still requires `startOnLoad: false` and `securityLevel: "strict"`. Checked against the previous `mermaidRender.ts`: the three appearance cases fail there.

## Out of scope

- `mulmoscript-plugin`'s beat HTML loads `mermaid@10` from a CDN for MulmoCast beats; it does not use the npm dependency.
- Publishing `markdown-utils` / `markdown-plugin` and moving consumers' ranges happens after merge (`/publish`, bottom-up).
