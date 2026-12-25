import type { JournalLine } from "../api";

export interface OpeningRow {
  debit: number | null;
  credit: number | null;
}

/** The empty string is what `v-model.number` leaves in a cleared field. */
function amountKey(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Equal for two states of the form that would save the same opening: a field
 *  cleared again, a zero and a row nobody has typed in are all "nothing". */
export function openingSnapshot(asOfDate: string, rows: Readonly<Record<string, OpeningRow>>): string {
  const amounts = Object.entries(rows)
    .map(([code, row]) => [code, amountKey(row.debit), amountKey(row.credit)] as const)
    .filter(([, debit, credit]) => debit !== 0 || credit !== 0)
    .sort(([left], [right]) => (left < right ? -1 : 1));
  return JSON.stringify([asOfDate, amounts]);
}

const AMOUNT_DECIMALS = 6;

function addAmount(total: number | null, amount: number | undefined): number | null {
  if (amount === undefined) return total;
  return Number(((total ?? 0) + amount).toFixed(AMOUNT_DECIMALS));
}

/** An opening may name an account on several lines; the form has one row for
 *  each, so the row holds their sum. */
export function openingRows(lines: readonly JournalLine[]): Record<string, OpeningRow> {
  return lines.reduce<Record<string, OpeningRow>>((rows, { accountCode, debit, credit }) => {
    const row = rows[accountCode] ?? { debit: null, credit: null };
    return { ...rows, [accountCode]: { debit: addAmount(row.debit, debit), credit: addAmount(row.credit, credit) } };
  }, {});
}

/** Whether every amount in the form is on one of these accounts. The others
 *  have no row on screen and would be left out of a save. */
export function everyAmountHasAccount(rows: Readonly<Record<string, OpeningRow>>, codes: ReadonlySet<string>): boolean {
  return Object.entries(rows).every(([code, row]) => codes.has(code) || (amountKey(row.debit) === 0 && amountKey(row.credit) === 0));
}

export interface DraftState {
  /** The form as it is now. */
  form: string;
  /** What it was last filled with, or null before the first read. */
  filledWith: string | null;
  /** What the last read found. */
  lastRead: string;
  /** A field is being typed in: 9 may be on its way to 95. */
  typing: boolean;
}

/** What to do with the form once the file or the form has changed: `fill` it
 *  from the file, `settle` a draft that says the same as the file, or `keep`
 *  what is typed. */
export function reconcileDraft({ form, filledWith, lastRead, typing }: DraftState): "fill" | "settle" | "keep" {
  if (typing) return "keep";
  if (form === lastRead) return "settle";
  return filledWith === null || form === filledWith ? "fill" : "keep";
}
