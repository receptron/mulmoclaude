# fix: saving a record undoes what was changed in it meanwhile (#3932)

## Cause

The edit form and the table's inline controls sent the whole record as the page held it, and
`PUT /api/collections/:slug/items/:itemId` wrote it over the file. So a save undid every other change made since, brought a
deleted record back, and (from the form) dropped keys that the schema does not declare.

## Fix

A save says what was changed, and the server puts that into the record as it is stored now.

- `core/recordPatch.ts`: `{ set, unset, fill }`. `unset` names cleared fields, because JSON drops `undefined`; `fill` holds
  values for fields that hold nothing in the record.
- `draftPatch` compares the draft with the draft as the form was opened. Both go through `draftToRecord` with the schema of
  now, so neither a value the form reads differently nor a field that left the schema counts as a change.
- `CollectionStore.update(itemId, change)` reads, changes and writes without anything landing in between: a lock per record
  shared with `write` and `delete` in the file store, a transaction in SQLite and Firestore. A record that is gone is refused; one that is
  there but cannot be read is an error, not a record that is gone.
- `patchItem` (core, server side) applies the patch through it.
- `PATCH` on the item route, with 410 for a record that is gone, so that a missing collection or route is not taken for it. `PUT` stays as it was, for hosts and scripts that use it.
- `CollectionUi.patchItem` is optional. A host without it gets the whole record through `updateItem`, as before.

When the record is gone, the form says so and keeps what was typed.

## Decided

- **The same field changed on both sides: the later save wins.** Asking the person would need the record as it was opened on
  the wire and a way to choose.
- A required checkbox (a field of the record itself, not of a table row) that the record had no value for, and that nobody
  touched, is written as `false` only if it is still missing.
- A `table` field is one value: changing a row sends all rows.

## Left out

- An agent that writes the file itself, or another process with the same workspace open, can still land between the read and the write.
- A mutate action, `manageCollection` with `mode: "merge"`, a feed refresh and a phone view's update read, merge and write by themselves. They can
  still write over a save that lands in between; `update` is there for them.
- A number that a double cannot hold is rounded when its record is saved, as by every other writer of records.
- The patch is not checked against the schema, like `PUT`.
- MulmoTerminal has its own item route and binding. It needs both before this reaches it.

## Tests

`test_recordPatch.ts`, `test_draft.ts` (core), `test_patchItem.ts` (against files),
`test_storeContract.ts` (`update`, on every writable store), `test_collectionsItemPatch.ts` (the route), and
`e2e/tests/collection-save-keeps-other-changes.spec.ts`.
