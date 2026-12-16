// Which of presentSpreadsheet's two calls a request is, and what an edit wrote.
// Since @gui-chat-plugin/spreadsheet 6, a call naming a saved workbook by `path` edits it in place;
// one without `path` creates a new workbook. The package validates the rest of either shape.

import type { SpreadsheetArgs, SpreadsheetEditArgs, SpreadsheetToolData } from "@gui-chat-plugin/spreadsheet";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export const isSpreadsheetEditCall = (args: unknown): args is SpreadsheetEditArgs => isRecord(args) && args.path !== undefined;

export const isSpreadsheetCreateCall = (args: unknown): args is SpreadsheetArgs => isRecord(args) && args.path === undefined;

/** The workbook an edit saved, or undefined when it wrote nothing (a conflict leaves `data` unset). */
export const editedWorkbookPath = (data: SpreadsheetToolData | undefined): string | undefined => (typeof data?.sheets === "string" ? data.sheets : undefined);
