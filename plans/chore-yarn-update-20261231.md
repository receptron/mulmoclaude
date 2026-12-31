# Dependency update (2026-12-31)

## Goal

Bring the root and every workspace to the latest versions before the next `mulmoclaude` release,
together with `@gui-chat-plugin/spreadsheet` 6.3.0 (#3952, merged into this branch).

## Approach

`npm-check-updates` for all workspaces, `yarn upgrade` within the ranges, then
`yarn-deduplicate --strategy highest`.

## Held back

- `typescript` stays at 6, as agreed for all repositories.
- `puppeteer` stays at 25: `@gui-chat-plugin/shapescript` declares `^25` as a peer.
- `@marp-team/marp-core` stays at 4: 5 moves code highlighting and math out of the default entry and
  replaces highlight.js with Shiki, so slides would look different. It needs its own change.
- `iconv-lite` stays at 0.7: 1.0 decodes UTF-16 differently, and CSV collections read files through
  it. It needs its own check.
