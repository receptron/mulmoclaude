# feat: a real code editor inside the presentDocument card (#3796, part 1)

## Scope

Part 1 of #3796: the editor itself. Not in this PR:

- the "Chat" button that hands the agent a diff of the user's edits (needs a record of
  what the agent last saw — its own design, its own PR);
- images under `artifacts/images/` in MulmoTerminal (receptron/mulmoterminal#3925, other repo);
- the Marp branch. `MarpSplitEditor` is also mounted by the host's File Explorer
  (`FileContentRenderer.vue`), so swapping its textarea changes a second surface.

## What changes (non-Marp branch of `markdown-plugin/src/plugins/markdown/View.vue`)

1. **CodeMirror 6 replaces the source `<textarea>`.** New `SourceEditor.vue` beside the View:
   line numbers, history (undo/redo), search & replace panel (⌘F / Ctrl+F), markdown
   highlighting, line wrapping, active line, selection-match highlight. Copy / cut / paste
   are the browser's. CM6 mounts its styles into a shadow root on its own, which matters
   because MulmoTerminal renders this View inside one.
2. **⌘S / Ctrl+S saves without closing the editor.** "Apply Changes" keeps its meaning
   (save and close). An unsaved-changes dot shows while the buffer differs from disk.
3. **A pane too narrow to split: switch, don't stack.** "Too narrow" is the existing split
   rule, unchanged: the card splits when its width exceeds `min(80vh, 720px)` (the split
   pane's own height — the card's real height is not usable under StackView). Otherwise,
   while editing, the card shows
   either the editor or the rendered document, with a toggle between them. The rendered
   side shows the buffer, so edits are visible before saving. Wide panes keep the existing
   side-by-side split.
4. **Bookmark rail and scroll sync move onto CodeMirror's API.** Marker positions come
   from `lineBlockAt(offset).top` / `contentHeight`; a click sets the selection and scrolls
   with `EditorView.scrollIntoView(pos, { y: "start" })`. `bookmarkGeometry.ts` (the hidden
   textarea mirror) becomes unused and is removed.

5. **One write queue** (`writeQueue.ts`): Apply, ⌘S and auto save share a FIFO, so a save
   pressed while another is in flight is queued rather than dropped, and each write is bound
   to the document (result uuid + path) it was asked for. Inline saves no longer reset the
   editor through the result watcher, and saving an emptied buffer keeps the editor mounted.

## Dependencies

`@codemirror/{state,view,commands,search,language,lang-markdown}` are host-provided: the
plugin declares them as `peerDependencies` + `devDependencies` (CLAUDE.md's rule for
host-owned packages) and keeps them in the vite `external` list. CodeMirror keeps identity
in module state, so a nested second copy would break it; a peer fails loudly instead. The
MulmoClaude launcher declares all six in `devDependencies` (its client is bundled at build
time, as with `vue`). MulmoTerminal has to declare them too — a separate PR in that repo.

## Line endings

CodeMirror's document is LF-joined, as a textarea's API value was. The editor emits only on
a user edit, so opening a CRLF file does not mark it changed. The external→editor sync
compares LF-normalised text so a CRLF `modelValue` does not re-dispatch forever.

## Tests

- `e2e/tests/markdown-bookmarks.spec.ts`: re-targeted from `textarea.markdown-editor` to the
  CodeMirror DOM (`.cm-scroller`, `.cm-activeLine`, the top visible `.cm-line`).
- New e2e: ⌘S writes (`saveDoc` dispatched) and the editor stays open; the narrow-pane
  toggle; ⌘F opens the search panel.
