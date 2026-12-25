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
