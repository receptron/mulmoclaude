// presentSpreadsheet's tool calls as POST /api/spreadsheet receives them. Since
// @gui-chat-plugin/spreadsheet 6 a call either creates a workbook (sheets / xlsx) or edits a saved
// one in place (path + edits), and may export files; the package's own selector tells the two
// apart and refuses a mix. The View's load / save dispatch has its own channel and is not a call.

import type { FileOps } from "gui-chat-protocol";
import { isSpreadsheetDispatchArgs, type SpreadsheetArgs, type SpreadsheetEditArgs } from "@gui-chat-plugin/spreadsheet";
import { isRecord } from "../utils/types.js";

export const isSpreadsheetToolCall = (body: unknown): body is SpreadsheetArgs | SpreadsheetEditArgs => isRecord(body) && !isSpreadsheetDispatchArgs(body);

type WriteIf = NonNullable<FileOps["writeIf"]>;

const reportingWriteIf =
  (writeIf: WriteIf, onChange: (relPath: string) => void): WriteIf =>
  async (relPath, content, expect) => {
    const stored = await writeIf(relPath, content, expect);
    onChange(relPath);
    return stored;
  };

/** `files`, reporting each file a write or delete has finished changing. A call writes the
 *  workbook first and its exports after, so a later failure still leaves earlier files changed. */
export const reportingChanges = (files: FileOps, onChange: (relPath: string) => void): FileOps => ({
  ...files,
  ...(files.writeIf === undefined ? {} : { writeIf: reportingWriteIf(files.writeIf, onChange) }),
  write: async (relPath, content) => {
    await files.write(relPath, content);
    onChange(relPath);
  },
  unlink: async (relPath) => {
    await files.unlink(relPath);
    onChange(relPath);
  },
});

/** The reply for a call that failed after it had already changed files. It is a normal reply,
 *  not an error: an HTTP error's body is dropped by the browser and truncated by the MCP bridge,
 *  and the caller must learn which files changed before it retries. Files come first for that reason. */
export const partialChangeReply = (cause: unknown, changed: readonly string[]): { message: string } => {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return {
    message: `Stopped partway. These files were already written, so do not repeat the change that wrote them: ${changed.join(", ")}. Then it failed: ${reason}`,
  };
};
