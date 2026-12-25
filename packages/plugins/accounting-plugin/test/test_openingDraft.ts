import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { everyAmountHasAccount, openingRows, openingSnapshot, reconcileDraft, type OpeningRow, type OpeningRows } from "../src/vue/components/openingDraft";

const DATE = "2026-01-01";
const CASH: OpeningRow = { debit: 7, credit: null };
const EQUITY: OpeningRow = { debit: null, credit: 7 };
const SAVED: OpeningRows = new Map([
  ["1000", CASH],
  ["3000", EQUITY],
]);
const savedBut = (code: string, row: OpeningRow): OpeningRows => new Map([...SAVED, [code, row]]);
// `v-model.number` hands the component a string when a field is cleared.
const CLEARED: OpeningRow = JSON.parse('{"debit":"","credit":""}');

describe("openingSnapshot", () => {
  it("differs when the date, an amount, a side or an account differs", () => {
    const saved = openingSnapshot(DATE, SAVED);
    assert.notEqual(openingSnapshot("2026-01-02", SAVED), saved);
    assert.notEqual(openingSnapshot(DATE, savedBut("1000", { debit: 8, credit: null })), saved);
    assert.notEqual(openingSnapshot(DATE, savedBut("1000", { debit: null, credit: 7 })), saved);
    assert.notEqual(openingSnapshot(DATE, savedBut("2000", { debit: 1, credit: null })), saved);
    assert.notEqual(openingSnapshot(DATE, new Map([["1000", CASH]])), saved);
  });

  it("is the same whatever the order of the rows", () => {
    assert.equal(openingSnapshot(DATE, new Map([...SAVED].reverse())), openingSnapshot(DATE, SAVED));
  });

  it("counts an empty row, a zero and a cleared field as nothing", () => {
    const saved = openingSnapshot(DATE, SAVED);
    [{ debit: null, credit: null }, { debit: 0, credit: 0 }, { debit: Number.NaN, credit: null }, CLEARED].forEach((row) => {
      assert.equal(openingSnapshot(DATE, savedBut("2000", row)), saved);
    });
  });
});

describe("openingRows", () => {
  it("adds up the lines of one account, each side by itself", () => {
    const rows = openingRows([
      { accountCode: "1000", debit: 0.1 },
      { accountCode: "3000", credit: 9 },
      { accountCode: "1000", debit: 0.2 },
      { accountCode: "1000", credit: 4 },
    ]);
    assert.deepEqual(
      rows,
      new Map([
        ["1000", { debit: 0.3, credit: 4 }],
        ["3000", { debit: null, credit: 9 }],
      ]),
    );
  });

  it("adds exactly, whatever the size of the amounts", () => {
    const debits = (...amounts: number[]) => openingRows(amounts.map((debit) => ({ accountCode: "1000", debit }))).get("1000")?.debit;
    assert.equal(debits(1.0000004), 1.0000004);
    assert.equal(debits(0.0033333, 0.0033333, 0.0033334), 0.01);
    assert.equal(debits(123456789012.34, 0.01), 123456789012.35);
    assert.equal(debits(1000000000000000, 1), 1000000000000001);
    assert.equal(debits(1e21, 1e21), 2e21);
    assert.equal(debits(1e-7, 2e-7), 3e-7);
    assert.equal(debits(0), 0);
  });

  it("has no rows for an opening without lines", () => {
    assert.deepEqual(openingRows([]), new Map());
  });
});

describe("everyAmountHasAccount", () => {
  it("is false only when an amount is on an account the chart does not have", () => {
    assert.equal(everyAmountHasAccount(SAVED, new Set(["1000", "3000"])), true);
    assert.equal(everyAmountHasAccount(SAVED, new Set(["1000"])), false);
    assert.equal(everyAmountHasAccount(SAVED, new Set()), false);
    assert.equal(everyAmountHasAccount(savedBut("2000", CLEARED), new Set(["1000", "3000"])), true);
    assert.equal(everyAmountHasAccount(new Map(), new Set()), true);
  });
});

describe("reconcileDraft", () => {
  it("leaves the form alone while a field is being typed in", () => {
    ["seven", "nine", "other"].forEach((form) => {
      assert.equal(reconcileDraft({ form, filledWith: "seven", lastRead: "nine", typing: true }), "keep");
    });
  });

  it("fills an untouched form, settles one that says the same, and keeps a draft", () => {
    const decide = (form: string, filledWith: string | null) => reconcileDraft({ form, filledWith, lastRead: "nine", typing: false });
    assert.equal(decide("seven", "seven"), "fill");
    assert.equal(decide("empty", null), "fill");
    assert.equal(decide("nine", "seven"), "settle");
    assert.equal(decide("nine", null), "settle");
    assert.equal(decide("other", "seven"), "keep");
  });
});
