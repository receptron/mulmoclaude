import { test } from "node:test";
import assert from "node:assert/strict";

import { applyRecordPatch, fieldPatch, parseRecordPatch, recordPatchBetween } from "../../src/collection/core/recordPatch.ts";
import type { CollectionItem } from "../../src/collection/core/schema.ts";

const VALUES: readonly unknown[] = [undefined, "", "a", 0, 1, false, true, null, ["a"], [{ name: "a" }], { nested: 1 }];
const KEYS = ["title", "__proto__", "toString"] as const;

const recordOf = (values: readonly unknown[]): CollectionItem =>
  Object.fromEntries(KEYS.map((key, index): [string, unknown] => [key, values[index]]).filter(([, value]) => value !== undefined));

const RECORDS = VALUES.flatMap((first) => VALUES.flatMap((second) => VALUES.map((third) => recordOf([first, second, third])))).filter(
  (_record, index) => index % 7 === 0,
);

test("the patch between two records turns the one into the other, also over the wire", () => {
  RECORDS.forEach((before) =>
    RECORDS.forEach((after) => {
      const sent = parseRecordPatch(JSON.parse(JSON.stringify(recordPatchBetween(before, after))));
      assert.ok(sent);
      assert.deepEqual(Object.entries(applyRecordPatch(before, sent)).sort(), Object.entries(after).sort());
    }),
  );
});

test("a patch keeps what it does not name, also a key the schema does not know", () => {
  const patch = recordPatchBetween({ title: "a", memo: "old" }, { title: "b" });
  assert.deepEqual(applyRecordPatch({ title: "a", memo: "new", status: "done", source: "import" }, patch), { title: "b", status: "done", source: "import" });
});

test("fieldPatch sets a value and unsets undefined", () => {
  assert.deepEqual(fieldPatch("done", false), { set: { done: false }, unset: [] });
  assert.deepEqual(fieldPatch("status", undefined), { set: {}, unset: ["status"] });
});

test("parseRecordPatch takes any part alone and refuses any other shape", () => {
  assert.deepEqual(parseRecordPatch({ set: { a: 1 } }), { set: { a: 1 }, unset: [], fill: {} });
  assert.deepEqual(parseRecordPatch({ unset: ["a"] }), { set: {}, unset: ["a"], fill: {} });
  assert.deepEqual(parseRecordPatch({ fill: { a: false } }), { set: {}, unset: [], fill: { a: false } });
  [undefined, null, "x", [], { set: [] }, { set: null }, { set: "x" }, { unset: "a" }, { unset: [1] }, { unset: null }, { fill: [] }, { fill: null }].forEach(
    (body) => assert.equal(parseRecordPatch(body), null, JSON.stringify(body)),
  );
});

test("a removed field stays removed when `fill` names it too", () => {
  assert.deepEqual(applyRecordPatch({ id: "a", agreed: true }, { set: {}, unset: ["agreed"], fill: { agreed: false } }), { id: "a" });
});

test("`fill` gives a value to a field that holds nothing, and to no other", () => {
  const agreedAfter = (stored: CollectionItem): unknown => applyRecordPatch(stored, { set: {}, unset: [], fill: { agreed: false } }).agreed;
  [{}, { agreed: undefined }, { agreed: null }, { agreed: "" }].forEach((stored) => assert.equal(agreedAfter(stored), false, JSON.stringify(stored)));
  [true, 0, "yes"].forEach((agreed) => assert.equal(agreedAfter({ agreed }), agreed));
});
