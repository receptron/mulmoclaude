import type { Page } from "@playwright/test";
import { toLocalIsoDate } from "../../packages/mulmoclaude/server/utils/date.ts";

const YEAR = 2026;
const JUNE_INDEX = 5;
const DAY_OF_MONTH = 12;
const NOON_HOUR = 12;

const noonOn = (day: number): Date => new Date(YEAR, JUNE_INDEX, day, NOON_HOUR);

/** Noon, mid-month. The browser must run in this process's time zone, as Playwright does by default. */
export const FIXED_NOW = noonOn(DAY_OF_MONTH);

/** `YYYY-MM-DD` for a day in the month of `FIXED_NOW`. */
export const fixedMonthDay = (day: number): string => toLocalIsoDate(noonOn(day));

export const FIXED_TODAY = fixedMonthDay(DAY_OF_MONTH);

/** Make the page read `FIXED_NOW` as the current time. Timers keep running. */
export const fixPageClock = (page: Page): Promise<void> => page.clock.setFixedTime(FIXED_NOW);
