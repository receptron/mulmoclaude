# fix: saving a record undoes what was changed in it meanwhile (#3932)

## Cause

The edit form and the table's inline controls sent the whole record as the page held it, and
`PUT /api/collections/:slug/items/:itemId` wrote it over the file. So a save undid every other change made since, brought a
deleted record back, and (from the form) dropped keys that the schema does not declare.

## Fix

A save says what was changed, and the server puts that into the record as it is stored now.

- `core/recordPatch.ts`: `{ set, unset }`. `unset` names cleared fields, because JSON drops `undefined`.
- `draftPatch` compares the draft with the draft as the form was opened. Both go through `draftToRecord` with the schema of
  now, so neither a value the form reads differently nor a field that left the schema counts as a change.
- `patchItem` (core, server side) reads, merges and writes, one at a time per record. A record that is gone is refused.
- `PATCH` on the item route. `PUT` stays as it was, for hosts and scripts that use it.
- `CollectionUi.patchItem` is optional. A host without it gets the whole record through `updateItem`, as before.

When the record is gone, the form says so and keeps what was typed.

## Decided

- **The same field changed on both sides: the later save wins.** Asking the person would need the record as it was opened on
  the wire and a way to choose.
- A required boolean the stored record lacks is still written as `false` by a save, as before.
- A `table` field is one value: changing a row sends all rows.

## Left out

- Writers that do not go through `patchItem` (an agent writing the file, `PUT`, a mutate action) can still land between its
  read and its write.
- MulmoTerminal has its own item route and binding. It needs both before this reaches it.

## Tests

`test_recordPatch.ts`, `test_draft.ts` (core), `test_patchItem.ts` (against files), and
`e2e/tests/collection-save-keeps-other-changes.spec.ts`.
