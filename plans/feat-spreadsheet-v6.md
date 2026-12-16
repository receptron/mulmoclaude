# feat: adopt @gui-chat-plugin/spreadsheet 6.0.0 (#3850)

MulmoTerminal moved to 6.0.0 in receptron/mulmoterminal#4074. Both hosts read the same workspace, so MulmoClaude on 5.2.0 shows `#NAME?` for v6-only features (defined names, the new functions) in workbooks MulmoTerminal wrote.

## Decisions (owner)

- **Writes allowed.** v6's `presentSpreadsheet` can edit a saved workbook in place (`path` + `edits`, optional `baseVersion`) and export files under `artifacts/`, overwriting an existing one. Both are allowed, as in MulmoTerminal.
- **Built-in names win.** agentcalc refuses a workbook function named like a built-in and the built-in is used. Accepted. Two upstream problems go to gui-chat-plugins: a workbook saved before the name became a built-in changes its result with no warning in the View or charts, and the create reply says such calls show `#NAME?` when they run the built-in.

## Changes

1. `packages/mulmoclaude/package.json`: `@gui-chat-plugin/spreadsheet` `^6.0.0`. Lockfile from `main` with a plain `yarn install`, so root `resolutions` stay applied.
2. `server/plugins/spreadsheet-call.ts` (pure): `isSpreadsheetEditCall` (a defined `path`) / `isSpreadsheetCreateCall`, and `editedWorkbookPath` (the path an edit saved; a conflict leaves `data` unset).
3. `server/api/routes/plugins.ts`: `POST /api/spreadsheet` sends edit calls to `executeSpreadsheetEditCall` and announces the saved file with `publishFileChange`, so an open View reloads. The package confines `path` itself.
4. `packages/core/assets/helps/spreadsheet.md`: "Available Functions" regenerated from `registeredFunctionsByCategory()` (`test_helpFunctions.ts` requires an exact match).
5. `e2e/tests/spreadsheet.spec.ts`: sheet tabs are `tab`s (a single sheet shows one, selected) and the formula input is a `combobox`.

## Tests

- `test/plugins/spreadsheet/test_spreadsheetCall.ts`: both guards on normal, malformed and non-object bodies; `editedWorkbookPath` on a saved path, no data, and an inline workbook.
- `test/routes/test_spreadsheetRoute.ts`: an edit changes the same file and creates no new one; a stale `baseVersion` writes nothing; the version from one reply is accepted by the next; a non-object body is refused. Routing edits back to `executeSpreadsheet` turns the edit cases red.

## Not in scope

- `@mulmoclaude/core` version bump (the help ships with its next publish).
- Changing the built-in-wins rule.
