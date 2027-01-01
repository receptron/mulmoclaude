import type { Page } from "@playwright/test";

const YEAR = 2026;
const JUNE_INDEX = 5;
const DAY_OF_MONTH = 12;
const NOON_HOUR = 12;

/** Noon, mid-month: no time zone or long run can move it into another day or month. */
export const FIXED_NOW = new Date(YEAR, JUNE_INDEX, DAY_OF_MONTH, NOON_HOUR);

/** `YYYY-MM-DD` for a day in the month of `FIXED_NOW`. */
export const fixedMonthDay = (day: number): string => `${YEAR}-${String(JUNE_INDEX + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

export const FIXED_TODAY = fixedMonthDay(DAY_OF_MONTH);

/** Make the page read `FIXED_NOW` as the current time. Timers keep running. */
export const fixPageClock = (page: Page): Promise<void> => page.clock.setFixedTime(FIXED_NOW);
