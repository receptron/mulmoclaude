# feat: adopt @gui-chat-plugin/spreadsheet 6.0.0 (#3850)

MulmoTerminal moved to 6.0.0 in receptron/mulmoterminal#4074. Both hosts read the same workspace, so MulmoClaude on 5.2.0 shows `#NAME?` for v6-only features (defined names, the new functions) in workbooks MulmoTerminal wrote.

## Decisions (owner)

- **Writes allowed.** v6's `presentSpreadsheet` can edit a saved workbook in place (`path` + `edits`, optional `baseVersion`) and export files under `artifacts/`, overwriting an existing one. Both are allowed, as in MulmoTerminal.
- **Built-in names win.** agentcalc refuses a workbook function named like a built-in and the built-in is used. Accepted. Two upstream problems go to gui-chat-plugins: a workbook saved before the name became a built-in changes its result with no warning in the View or charts, and the create reply says such calls show `#NAME?` when they run the built-in.

## Changes

1. `packages/mulmoclaude/package.json`: `@gui-chat-plugin/spreadsheet` `^6.0.0`. Lockfile from `main` with a plain `yarn install`, so root `resolutions` stay applied.
2. `server/plugins/spreadsheet-call.ts` (pure): `isSpreadsheetToolCall` (a plain object that is not the View's load/save dispatch), `reportingChanges` (wraps `FileOps` so each finished write or delete is reported), `partialChangeReply` (a normal reply, not an HTTP error, naming the files written before a later step failed; an error body is dropped by the browser and truncated by the MCP bridge).
3. `server/api/routes/plugins.ts`: `POST /api/spreadsheet` hands the call to the package's own `pluginCore.execute`, which picks create or edit and refuses a call that mixes them. Every file the call changed (workbook and exports) is announced with `publishFileChange`, also when a later export failed; the reply then names those files first, so a caller can avoid repeating them. Path rules are split: the package checks each path string (workbook under `artifacts/spreadsheets/`, exports and file sources under `artifacts/`), and the host's confined `FileOps` (`makeArtifactsFileOps` → `confined-file-ops.ts`) resolves the real target, including symlinks. Both are needed.
   3b. `server/events/file-change.ts`: workbook changes are forwarded to the `spreadsheet` plugin scope, where the v6 View subscribes, so an open View reloads (this also covers saves from another View through `spreadsheet-builtin.ts`).
4. `packages/core/assets/helps/spreadsheet.md`: "Available Functions" regenerated from `registeredFunctionsByCategory()` (`test_helpFunctions.ts` requires an exact match).
5. `e2e/tests/spreadsheet.spec.ts`: sheet tabs are `tab`s (a single sheet shows one, selected) and the formula input is a `combobox`.

## Tests

- `test/plugins/spreadsheet/test_spreadsheetCall.ts`: the call guard on create, edit, mixed, dispatch-shaped and non-object bodies; `reportingChanges` reports finished writes and deletes only; `partialChangeReply` names the files ahead of the reason and carries no data.
- `test/routes/test_spreadsheetRoute.ts`, with a recording publisher: an in-place edit changes the same file and is announced on the file channel and the spreadsheet scope; a stale `baseVersion` replies with the current version and writes and announces nothing; the reported version is accepted by the next call; a mixed call is refused with no files; an export is announced; a create whose second export fails replies 200 naming the workbook and the first export, announces both and not the blocked file; an edit whose only export fails replies 200 naming the workbook; the View's load/save shapes are refused and leave the workbook unchanged; non-calls are refused. Removing the scope forward, the announcements, or the file list each turns cases red.

## Not in scope

- `@mulmoclaude/core` version bump (the help ships with its next publish).
- Changing the built-in-wins rule.
