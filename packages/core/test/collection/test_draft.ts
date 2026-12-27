// `draftToRecord` decides which boolean fields land in a saved record. The
// decision reads `boolOriginallyPresent[key]` / `boolTouched[key]`; a bare
// index on a field named after an Object.prototype member (`toString`,
// `constructor`, `__proto__`) reads an inherited truthy function, so an
// untouched boolean would be written into every save. These tests pin the
// own-property guard: proto-named booleans stay omitted, real ones round-trip.
import { test } from "node:test";
import assert from "node:assert/strict";

import { draftPatch, draftToRecord } from "../../src/collection/core/draft.ts";
import { applyRecordPatch } from "../../src/collection/core/recordPatch.ts";
import type { CollectionFieldSpec, CollectionSchema } from "../../src/collection/core/schema.ts";
import type { EditState, TableRowDraft } from "../../src/collection/core/uiTypes.ts";

function emptyState(overrides: Partial<EditState> = {}): EditState {
  return { mode: "edit", text: {}, bool: {}, boolOriginallyPresent: {}, boolTouched: {}, table: {}, originalId: null, ...overrides };
}

function schemaWith(fields: CollectionSchema["fields"]): CollectionSchema {
  return { title: "T", icon: "x", primaryKey: "id", dataPath: "data/t", fields };
}

test("omits an untouched boolean field named after a prototype member", () => {
  const schema = schemaWith({
    id: { type: "string", label: "Id", primary: true },
    // `satisfies` keeps `type` narrowed: a `toString` key on a Record<string, …>
    // otherwise picks up Object.prototype.toString and widens the value to string.
    toString: { type: "boolean", label: "Flag" } satisfies CollectionFieldSpec,
  });
  const record = draftToRecord(emptyState(), schema);
  assert.equal(Object.hasOwn(record, "toString"), false);
});

test("emits a touched boolean and omits an untouched sibling", () => {
  const schema = schemaWith({
    id: { type: "string", label: "Id", primary: true },
    done: { type: "boolean", label: "Done" },
    active: { type: "boolean", label: "Active" },
  });
  const state = emptyState({ bool: { done: true }, boolTouched: { done: true } });
  const record = draftToRecord(state, schema);
  assert.equal(record.done, true);
  assert.equal(Object.hasOwn(record, "active"), false);
});

test("still emits a required boolean even when untouched", () => {
  const schema = schemaWith({
    id: { type: "string", label: "Id", primary: true },
    agreed: { type: "boolean", label: "Agreed", required: true },
  });
  const record = draftToRecord(emptyState(), schema);
  assert.equal(record.agreed, false);
});

test("omits an untouched boolean table sub-field named after a prototype member", () => {
  const row: TableRowDraft = { text: {}, bool: {}, boolOriginallyPresent: {}, boolTouched: {} };
  const schema = schemaWith({
    id: { type: "string", label: "Id", primary: true },
    rows: { type: "table", label: "Rows", of: { toString: { type: "boolean", label: "Flag" } satisfies CollectionFieldSpec } },
  });
  const record = draftToRecord(emptyState({ table: { rows: [row] } }), schema);
  assert.deepEqual(record.rows, [{}]);
});

// The WRITE side of the same hazard: the value reached the draft, but building
// the record by assignment ran the prototype setter for this one name, so the
// user's choice disappeared between the form and the save — on create AND on
// edit, where it also removed a value the record already had (Codex review on
// #2910).
test("saves the value of a field named __proto__ as an own property", () => {
  const PROTO_KEY = "__proto__";
  const schema = schemaWith({
    id: { type: "string", label: "Id", primary: true },
    [PROTO_KEY]: { type: "enum", label: "Proto", values: ["todo", "done"] } satisfies CollectionFieldSpec,
  });
  const text = Object.fromEntries([
    ["id", "x1"],
    [PROTO_KEY, "done"],
  ]);
  const record = draftToRecord(emptyState({ text }), schema);
  assert.equal(Object.hasOwn(record, PROTO_KEY), true, "the value must survive the save");
  assert.equal(record[PROTO_KEY], "done");
  assert.deepEqual(Object.keys(record).sort(), ["__proto__", "id"]);
});

const TASK_SCHEMA = schemaWith({
  id: { type: "string", label: "Id", primary: true },
  title: { type: "string", label: "Title" },
  count: { type: "number", label: "Count" },
  agreed: { type: "boolean", label: "Agreed", required: true },
  active: { type: "boolean", label: "Active" },
  lines: { type: "table", label: "Lines", of: { name: { type: "string", label: "Name" } } },
});

const lineRow = (name: string): TableRowDraft => ({ text: { name }, bool: {}, boolOriginallyPresent: {}, boolTouched: {} });

/** A draft as the form opens it, then changed by `edit`. */
function editedTask(edit: (draft: EditState) => void, agreedOnFile = true): EditState {
  const opened = emptyState({
    text: { id: "a", title: "Milk", count: "2" },
    bool: { agreed: false, active: false },
    boolOriginallyPresent: { agreed: agreedOnFile, active: false },
    boolTouched: { agreed: false, active: false },
    table: { lines: [lineRow("one")] },
    originalId: "a",
  });
  const draft: EditState = { ...structuredClone(opened), asOpened: opened };
  edit(draft);
  return draft;
}

const patchAfter = (edit: (draft: EditState) => void) => draftPatch(editedTask(edit), TASK_SCHEMA);

test("draftPatch is empty for a form saved as it was opened", () => {
  assert.deepEqual(
    patchAfter(() => {}),
    { set: {}, unset: [] },
  );
});

test("draftPatch names only what was changed", () => {
  assert.deepEqual(
    patchAfter((draft) => (draft.text.title = "Oat milk")),
    { set: { title: "Oat milk" }, unset: [] },
  );
  assert.deepEqual(
    patchAfter((draft) => (draft.text.count = "3")),
    { set: { count: 3 }, unset: [] },
  );
  assert.deepEqual(
    patchAfter((draft) => (draft.bool.agreed = true)),
    { set: { agreed: true }, unset: [] },
  );
  assert.deepEqual(
    patchAfter((draft) => (draft.table.lines = [lineRow("two")])),
    { set: { lines: [{ name: "two" }] }, unset: [] },
  );
});

test("draftPatch unsets a field that was cleared, and leaves one put back as it was", () => {
  assert.deepEqual(
    patchAfter((draft) => (draft.text.title = "")),
    { set: {}, unset: ["title"] },
  );
  assert.deepEqual(
    patchAfter((draft) => {
      draft.text.title = "Oat milk";
      draft.text.title = "Milk";
    }),
    { set: {}, unset: [] },
  );
});

test("draftPatch writes a boolean that was switched on and off again", () => {
  assert.deepEqual(
    patchAfter((draft) => (draft.boolTouched.active = true)),
    { set: { active: false }, unset: [] },
  );
});

test("a required boolean that was missing and left alone is written only when it is still missing", () => {
  const patch = draftPatch(
    editedTask((draft) => (draft.text.title = "Oat milk"), false),
    TASK_SCHEMA,
  );
  assert.deepEqual(patch, { set: { title: "Oat milk" }, unset: [], fill: { agreed: false } });
  assert.deepEqual(applyRecordPatch({ id: "a", title: "Milk" }, patch), { id: "a", title: "Oat milk", agreed: false });
  [null, ""].forEach((agreed) => assert.equal(applyRecordPatch({ id: "a", title: "Milk", agreed }, patch).agreed, false));
  assert.deepEqual(applyRecordPatch({ id: "a", title: "Milk", agreed: true }, patch), { id: "a", title: "Oat milk", agreed: true });
});

test("a required boolean that was missing and then chosen is written whatever is stored", () => {
  [true, false].forEach((choice) => {
    const chosen = editedTask((draft) => {
      draft.bool.agreed = choice;
      draft.boolTouched.agreed = true;
    }, false);
    assert.deepEqual(draftPatch(chosen, TASK_SCHEMA), { set: { agreed: choice }, unset: [] });
  });
});

test("a table that was not touched is left out, also when a row lacks a required checkbox", () => {
  const schema = schemaWith({ lines: { type: "table", label: "Lines", of: { packed: { type: "boolean", label: "Packed", required: true } } } });
  const opened = emptyState({ table: { lines: [{ text: {}, bool: { packed: false }, boolOriginallyPresent: { packed: false }, boolTouched: {} }] } });
  assert.deepEqual(draftPatch({ ...structuredClone(opened), asOpened: opened }, schema), { set: {}, unset: [] });
});

test("draftPatch does not clear a field that left the schema while the form was open", () => {
  const { title: __gone, ...fields } = TASK_SCHEMA.fields;
  assert.deepEqual(
    draftPatch(
      editedTask(() => {}),
      schemaWith(fields),
    ),
    { set: {}, unset: [] },
  );
});
