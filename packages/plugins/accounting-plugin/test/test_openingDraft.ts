import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { openingSnapshot, type OpeningRow } from "../src/vue/components/openingDraft";

const DATE = "2026-01-01";
const CASH: OpeningRow = { debit: 7, credit: null };
const EQUITY: OpeningRow = { debit: null, credit: 7 };
const SAVED: Record<string, OpeningRow> = { "1000": CASH, "3000": EQUITY };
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
    assert.equal(openingSnapshot(DATE, { b1: CASH, a1: EQUITY }), openingSnapshot(DATE, { a1: EQUITY, b1: CASH }));
  });

  it("counts an empty row, a zero and a cleared field as nothing", () => {
    const saved = openingSnapshot(DATE, SAVED);
    [{ debit: null, credit: null }, { debit: 0, credit: 0 }, { debit: Number.NaN, credit: null }, CLEARED].forEach((row) => {
      assert.equal(openingSnapshot(DATE, { ...SAVED, "2000": row }), saved);
    });
  });
});
