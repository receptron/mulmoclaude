# Formulas in diagram labels (#3933)

## Problem

mermaid 13 draws `$$…$$` in a label only while `@mermaid-js/plugin-math` is registered. Without it the TeX source is shown, and the render still succeeds with a warning in the console.

## Fix

- `loadMermaid()` in `packages/markdown-utils/src/markdown/mermaidRender.ts` registers the plugin after `initialize`, once per page. Every surface that draws diagrams in markdown goes through this function.
- The plugin is a regular dependency of `@mulmoclaude/markdown-utils`. A peer dependency would be a breaking change for every host.
- The `initialize` options stay the two that the appearance pin allows.

## Out of scope

Icons (`fa:`) in labels need icon packs that a host has to choose.

## Tests

`packages/mulmoclaude/test/utils/markdown/test_mermaidMathLabels.ts` draws diagrams with the real mermaid: formulas become glyphs, a price and invalid TeX stay readable.
