# A `marked` instance for presented documents (#3935)

## Problem

`View.vue` called `marked.use(…)` four times on every mount. `marked` is external to the plugin's bundle, so that is the host's global instance: opening a document changed every other Markdown view of the host.

## Fix

- `documentMarked.ts` owns a `Marked` instance with the raw-HTML rule, copy buttons, mermaid and maths.
- Documents in MulmoClaude used to get syntax colours, workspace links and wiki embeds only through the shared instance. `setDocumentMarkdownExtensions` hands those over explicitly; `setupMarked()` calls it. The plugin's own rules are registered after the host's, so the host cannot undo the raw-HTML rule.
- `[[wiki links]]` are not handed over: outside a wiki page that extension does nothing.

## Compatibility

A host that relied on the sharing has to call `setDocumentMarkdownExtensions`. Without the call its documents still render, without the host's extensions.

## Verification

- Old and new rendering compared over generated documents, with and without the host's extensions: identical.
- `packages/plugins/markdown-plugin/test/test_documentMarked.ts` and `e2e/tests/markdown-own-parser.spec.ts`.
