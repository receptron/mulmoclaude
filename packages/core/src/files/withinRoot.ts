// Synchronous containment and whole-file reads for callers that cannot await (prompt assembly, the wiki engine's
// sync readers). The read opens first and then proves where the path leads, like `openVerifiedWithinScope`.

import type { BigIntStats } from "node:fs";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { isInsideRoot, realpathSyncOrNull } from "./containment.js";

const PERMISSION_BITS = 0o777;

// A FIFO must not block the server, and a link is refused at open where the OS can; both flags are undefined on
// Windows, where the check after the open is what refuses a link out.
const READ_FLAGS = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

// Checked after the open, so a folder or file swapped for a link out between the caller's check and the open, or
// swapped back before this check, is refused: where the path leads now must be inside and be the opened file.
function isOpenedFileInside(rootReal: string, absPath: string, opened: BigIntStats): boolean {
  const real = realpathSyncOrNull(absPath);
  if (real === null || !opened.isFile()) return false;
  if (!isInsideRoot(rootReal, real)) return false;
  const onDisk = lstatSync(real, { bigint: true });
  return onDisk.isFile() && onDisk.dev === opened.dev && onDisk.ino === opened.ino;
}

/** Text of a regular file inside `rootReal` (a realpath), or null when it is missing, leads outside, is a FIFO or
 *  other non-file, or is unreadable. */
export async function readTextWithinRoot(rootReal: string, absPath: string): Promise<string | null> {
  const bytes = await readBytesWithinRoot(rootReal, absPath);
  return bytes === null ? null : Buffer.from(bytes.content).toString("utf-8");
}

/** The same read as bytes, with the file's permission bits. */
export async function readBytesWithinRoot(rootReal: string, absPath: string): Promise<FileBytes | null> {
  try {
    const handle = await open(absPath, READ_FLAGS);
    try {
      const opened = await handle.stat({ bigint: true });
      return isOpenedFileInside(rootReal, absPath, opened) ? { content: await handle.readFile(), mode: Number(opened.mode) & PERMISSION_BITS } : null;
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

export interface FileBytes {
  content: Uint8Array;
  mode: number;
}

/** Sync twin of `readTextWithinRoot`. */
export function readTextWithinRootSync(rootReal: string, absPath: string): string | null {
  const bytes = readBytesWithinRootSync(rootReal, absPath);
  return bytes === null ? null : Buffer.from(bytes.content).toString("utf-8");
}

/** Sync twin of `readBytesWithinRoot`. */
export function readBytesWithinRootSync(rootReal: string, absPath: string): FileBytes | null {
  try {
    const descriptor = openSync(absPath, READ_FLAGS);
    try {
      const opened = fstatSync(descriptor, { bigint: true });
      return isOpenedFileInside(rootReal, absPath, opened) ? { content: readFileSync(descriptor), mode: Number(opened.mode) & PERMISSION_BITS } : null;
    } finally {
      closeSync(descriptor);
    }
  } catch {
    return null;
  }
}
