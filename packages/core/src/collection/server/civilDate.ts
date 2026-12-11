// Timezone-free calendar dates for recurrence math.

/** A timezone-free calendar date. `m` is 1-12. */
export interface CivilDate {
  y: number;
  m: number;
  d: number;
}

/** Days in `month` (1-12) of `year`, leap-year-aware. `new Date(y, m, 0)`
 *  is day 0 of the *next* month = the last day of `month`; `.getDate()`
 *  reads the civil day regardless of timezone. */
export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}
