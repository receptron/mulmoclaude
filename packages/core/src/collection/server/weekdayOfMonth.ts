// "The first and third Friday", "the last Friday": the next date that falls
// on a weekday of the month. Pure civil-date math, like the rest of spawn.

import { LAST_WEEK_OF_MONTH, WEEKDAYS } from "../core/schemaZ";
import { daysInMonth, type CivilDate } from "./civilDate";

const DAYS_PER_WEEK = 7;
const MONTHS_PER_YEAR = 12;
// The Gregorian calendar repeats every 400 years, so a rule with no match in
// that span (only a week that never exists in the stepped-to months) has none.
const MAX_MONTHS_SEARCHED = 400 * MONTHS_PER_YEAR;

type Weekday = (typeof WEEKDAYS)[number];

export interface WeekdayOfMonthRule {
  /** `1`-`5`, or `-1` for the last such weekday of the month. */
  weeks: readonly number[];
  /** Undefined: the weekday of the source date. */
  weekday: Weekday | undefined;
  /** Months between the source's month and the next month searched. */
  intervalMonths: number;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: CivilDate): number {
  return new Date(Date.UTC(date.y, date.m - 1, date.d)).getUTCDay();
}

/** Day of the month of the `week`-th `weekday` (0-6), or null when the
 *  month has no such week (a fifth Friday in a month with four). */
export function nthWeekdayOfMonth(year: number, month: number, week: number, weekday: number): number | null {
  const lastDay = daysInMonth(year, month);
  if (week === LAST_WEEK_OF_MONTH) {
    const lastWeekday = weekdayOf({ y: year, m: month, d: lastDay });
    return lastDay - ((lastWeekday - weekday + DAYS_PER_WEEK) % DAYS_PER_WEEK);
  }
  const firstWeekday = weekdayOf({ y: year, m: month, d: 1 });
  const day = 1 + ((weekday - firstWeekday + DAYS_PER_WEEK) % DAYS_PER_WEEK) + (week - 1) * DAYS_PER_WEEK;
  return day <= lastDay ? day : null;
}

function matchingDays(year: number, month: number, weeks: readonly number[], weekday: number): number[] {
  return weeks
    .map((week) => nthWeekdayOfMonth(year, month, week, weekday))
    .filter((day): day is number => day !== null)
    .sort((left, right) => left - right);
}

function monthsAfter(date: CivilDate, months: number): { y: number; m: number } {
  const total = date.y * MONTHS_PER_YEAR + (date.m - 1) + months;
  return { y: Math.floor(total / MONTHS_PER_YEAR), m: (total % MONTHS_PER_YEAR) + 1 };
}

/** The next date after `source` matching `rule`: a later match in the
 *  source's own month, else the first match `intervalMonths` on, stepping
 *  again past months that have none (a missing fifth week is skipped).
 *  Null only when no month in the search span matches. */
export function nextWeekdayOfMonth(source: CivilDate, rule: WeekdayOfMonthRule): CivilDate | null {
  const weekday = rule.weekday === undefined ? weekdayOf(source) : WEEKDAYS.indexOf(rule.weekday);
  const laterThisMonth = matchingDays(source.y, source.m, rule.weeks, weekday).find((day) => day > source.d);
  if (laterThisMonth !== undefined) return { y: source.y, m: source.m, d: laterThisMonth };
  const steps = Math.floor(MAX_MONTHS_SEARCHED / rule.intervalMonths);
  for (let step = 1; step <= steps; step++) {
    const target = monthsAfter(source, step * rule.intervalMonths);
    const [first] = matchingDays(target.y, target.m, rule.weeks, weekday);
    if (first !== undefined) return { y: target.y, m: target.m, d: first };
  }
  return null;
}
