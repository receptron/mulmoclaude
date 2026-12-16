// presentSpreadsheet's tool calls as POST /api/spreadsheet receives them. Since
// @gui-chat-plugin/spreadsheet 6 a call either creates a workbook (sheets / xlsx) or edits a saved
// one in place (path + edits), and may export files; the package's own selector tells the two
// apart and refuses a mix. The View's load / save dispatch has its own channel and is not a call.

import type { FileOps } from "gui-chat-protocol";
import { isSpreadsheetDispatchArgs, type SpreadsheetArgs, type SpreadsheetEditArgs } from "@gui-chat-plugin/spreadsheet";
import { isRecord } from "../utils/types.js";

export const isSpreadsheetToolCall = (body: unknown): body is SpreadsheetArgs | SpreadsheetEditArgs => isRecord(body) && !isSpreadsheetDispatchArgs(body);

/** `files`, reporting each file a write or delete has finished changing. A call writes the
 *  workbook first and its exports after, so a later failure still leaves earlier files changed. */
export const reportingChanges = (files: FileOps, onChange: (relPath: string) => void): FileOps => ({
  ...files,
  write: async (relPath, content) => {
    await files.write(relPath, content);
    onChange(relPath);
  },
  unlink: async (relPath) => {
    await files.unlink(relPath);
    onChange(relPath);
  },
});

/** Why a call failed, naming the files it had already changed so a retry does not repeat them. */
export const failureAfterChanges = (cause: unknown, changed: readonly string[]): unknown => {
  if (changed.length === 0) return cause;
  const reason = cause instanceof Error ? cause.message : String(cause);
  return new Error(`${reason} These files were already written before it failed: ${changed.join(", ")}.`, { cause });
};
