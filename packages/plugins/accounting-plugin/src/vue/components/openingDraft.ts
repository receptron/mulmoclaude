import type { JournalLine } from "../api";

export interface OpeningRow {
  debit: number | null;
  credit: number | null;
}

/** The empty string is what `v-model.number` leaves in a cleared field. */
function amountKey(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** By account code. A Map, because codes are free text: as names of properties,
 *  "constructor" or "hasOwnProperty" would find something else. */
export type OpeningRows = Map<string, OpeningRow>;

/** Equal for two states of the form that would save the same opening: a field
 *  cleared again, a zero and a row nobody has typed in are all "nothing". */
export function openingSnapshot(asOfDate: string, rows: ReadonlyMap<string, OpeningRow>): string {
  const amounts = [...rows]
    .map(([code, row]) => [code, amountKey(row.debit), amountKey(row.credit)] as const)
    .filter(([, debit, credit]) => debit !== 0 || credit !== 0)
    .sort(([left], [right]) => (left < right ? -1 : 1));
  return JSON.stringify([asOfDate, amounts]);
}

/** A number as the decimal it is written as: `digits` / 10^`scale`. */
function decimalOf(amount: number): { digits: bigint; scale: number } {
  const [mantissa = "0", exponent = "0"] = String(amount).split("e");
  const [whole = "0", fraction = ""] = mantissa.split(".");
  const scale = fraction.length - Number(exponent);
  const digits = BigInt(whole + fraction);
  return scale >= 0 ? { digits, scale } : { digits: digits * 10n ** BigInt(-scale), scale: 0 };
}

/** Adds as on paper: 0.1 + 0.2 is 0.3, and nothing is rounded on the way. */
function sumOf(amounts: readonly number[]): number | null {
  if (amounts.length === 0) return null;
  const decimals = amounts.map(decimalOf);
  const scale = decimals.reduce((most, decimal) => Math.max(most, decimal.scale), 0);
  const total = decimals.reduce((sum, decimal) => sum + decimal.digits * 10n ** BigInt(scale - decimal.scale), 0n);
  return Number(`${total}e-${scale}`);
}

/** An opening may name an account on several lines; the form has one row for
 *  each, so the row holds their sum. */
export function openingRows(lines: readonly JournalLine[]): OpeningRows {
  const sides = new Map<string, { debits: number[]; credits: number[] }>();
  lines.forEach(({ accountCode, debit, credit }) => {
    const side = sides.get(accountCode) ?? { debits: [], credits: [] };
    if (debit !== undefined) side.debits.push(debit);
    if (credit !== undefined) side.credits.push(credit);
    sides.set(accountCode, side);
  });
  return new Map([...sides].map(([code, { debits, credits }]) => [code, { debit: sumOf(debits), credit: sumOf(credits) }]));
}

export function hasAmount(row: OpeningRow | undefined): boolean {
  return amountKey(row?.debit) !== 0 || amountKey(row?.credit) !== 0;
}

/** Whether every amount in the form is on one of these accounts. The others
 *  have no row on screen and would be left out of a save. */
export function everyAmountHasAccount(rows: ReadonlyMap<string, OpeningRow>, codes: ReadonlySet<string>): boolean {
  return [...rows].every(([code, row]) => codes.has(code) || !hasAmount(row));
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
