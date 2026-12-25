import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { openingSnapshot, type OpeningRow } from "../src/vue/components/openingDraft";

const DATE = "2026-01-01";
const SAVED: Record<string, OpeningRow> = { "1000": { debit: 7, credit: null }, "3000": { debit: null, credit: 7 } };
// `v-model.number` hands the component a string when a field is cleared.
const CLEARED: OpeningRow = JSON.parse('{"debit":"","credit":""}');

describe("openingSnapshot", () => {
  it("differs when the date, an amount, a side or an account differs", () => {
    const saved = openingSnapshot(DATE, SAVED);
    assert.notEqual(openingSnapshot("2026-01-02", SAVED), saved);
    assert.notEqual(openingSnapshot(DATE, { ...SAVED, "1000": { debit: 8, credit: null } }), saved);
    assert.notEqual(openingSnapshot(DATE, { ...SAVED, "1000": { debit: null, credit: 7 } }), saved);
    assert.notEqual(openingSnapshot(DATE, { ...SAVED, "2000": { debit: 1, credit: null } }), saved);
    assert.notEqual(openingSnapshot(DATE, { "1000": { debit: 7, credit: null } }), saved);
  });

  it("is the same whatever the order of the rows", () => {
    const reversed = Object.fromEntries(Object.entries({ b1: SAVED["1000"], a1: SAVED["3000"] }).reverse());
    assert.equal(openingSnapshot(DATE, reversed), openingSnapshot(DATE, { b1: SAVED["1000"], a1: SAVED["3000"] }));
  });

  it("counts an empty row, a zero and a cleared field as nothing", () => {
    const saved = openingSnapshot(DATE, SAVED);
    [{ debit: null, credit: null }, { debit: 0, credit: 0 }, { debit: Number.NaN, credit: null }, CLEARED].forEach((row) => {
      assert.equal(openingSnapshot(DATE, { ...SAVED, "2000": row }), saved);
    });
  });
});
