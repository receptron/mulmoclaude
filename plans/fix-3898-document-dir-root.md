# fix: relative images of a document at the filesystem root (#3898)

## Problem

The markdown plugin's view worked out a document's folder by cutting at the last `/`. For `/page.md` that gives `""`, which `rewriteMarkdownImageRefs` reads as the workspace root, so `./a.png` pointed at the workspace's `a.png` instead of `/a.png`. The host's file preview (`FileContentRenderer.vue`) had two more copies of the same calculation, without the plugin's `\` handling.

## Decision (option 2 of the issue)

- New shared helper `documentDirOf` in `@mulmoclaude/markdown-utils` (`src/files/documentDir.ts`): `\` → `/`, no separator → `""`, separator only at the start → `"/"`, otherwise everything before the last separator.
- The plugin view (normal preview and Marp) and both host call sites (Marp `baseDir`, preview `basePath` / `pdfBaseDir`) use it. The local copies are deleted.
- Versions: `markdown-utils` 4.1.0 (new export), `markdown-plugin` 9.0.1. Every declared range on them moves to the new version.

## Behaviour change, and what stays

Compared against the old code over generated paths: the plugin differs only for a path whose single separator is the first character; the host differs only there and where the path holds `\` (where it now matches the plugin).

Out of scope: the PDF route rejects an absolute `baseDir` and falls back to its default folder, for `/docs` today as much as for `/` now. Images of documents outside the workspace in a PDF are a separate question.

## Tests

`packages/markdown-utils/test/test_documentDir.ts`: the helper's table, and the rewritten image URL for root, bare and nested documents. Removing the root rule or the `\` rule turns it red.
