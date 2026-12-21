// Synchronous containment and whole-file reads for callers that cannot await (prompt assembly, the wiki engine's
// sync readers). The read opens first and then proves where the path leads, like `openVerifiedWithinScope`.

import type { BigIntStats } from "node:fs";
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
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

/** The bytes as UTF-8 text, read in place rather than copied first. */
export const textOfBytes = (content: Uint8Array): string => Buffer.from(content.buffer, content.byteOffset, content.byteLength).toString("utf-8");

/** Text of a regular file inside `rootReal` (a realpath), or null when it is missing, leads outside, is a FIFO or
 *  other non-file, or is unreadable. */
export async function readTextWithinRoot(rootReal: string, absPath: string): Promise<string | null> {
  try {
    const bytes = await readBytesWithinRoot(rootReal, absPath);
    return bytes === null ? null : textOfBytes(bytes.content);
  } catch {
    return null;
  }
}

/** A regular file inside `rootReal`, opened and proved to be the file the path leads to now; the caller closes it. */
export interface OpenedFile {
  handle: FileHandle;
  mode: number;
}

/** Null when the file is missing, leads outside, is a FIFO or other non-file, or cannot be opened. */
export async function openFileWithinRoot(rootReal: string, absPath: string): Promise<OpenedFile | null> {
  const handle = await open(absPath, READ_FLAGS).catch(() => null);
  if (handle === null) return null;
  const mode = await provenMode(rootReal, absPath, handle);
  if (mode !== null) return { handle, mode };
  await handle.close().catch(() => undefined);
  return null;
}

async function provenMode(rootReal: string, absPath: string, handle: FileHandle): Promise<number | null> {
  try {
    const opened = await handle.stat({ bigint: true });
    return isOpenedFileInside(rootReal, absPath, opened) ? Number(opened.mode) & PERMISSION_BITS : null;
  } catch {
    return null;
  }
}

/** The same read as bytes, with the file's permission bits. */
export async function readBytesWithinRoot(rootReal: string, absPath: string): Promise<FileBytes | null> {
  const file = await openFileWithinRoot(rootReal, absPath);
  if (file === null) return null;
  try {
    return { content: await file.handle.readFile(), mode: file.mode };
  } catch {
    return null;
  } finally {
    await file.handle.close().catch(() => undefined);
  }
}

export interface FileBytes {
  content: Uint8Array;
  mode: number;
}

/** Sync twin of `readTextWithinRoot`. */
export function readTextWithinRootSync(rootReal: string, absPath: string): string | null {
  try {
    const bytes = readBytesWithinRootSync(rootReal, absPath);
    return bytes === null ? null : textOfBytes(bytes.content);
  } catch {
    return null;
  }
}

/** Sync twin of `OpenedFile`: an opened file descriptor, which the caller closes. */
export interface OpenedDescriptor {
  descriptor: number;
  mode: number;
}

/** Sync twin of `openFileWithinRoot`. */
export function openFileWithinRootSync(rootReal: string, absPath: string): OpenedDescriptor | null {
  const descriptor = openOrNullSync(absPath);
  if (descriptor === null) return null;
  const opened = provenOpenedSync(rootReal, absPath, descriptor);
  if (opened !== null) return { descriptor, mode: Number(opened.mode) & PERMISSION_BITS };
  closeQuietlySync(descriptor);
  return null;
}

function openOrNullSync(absPath: string): number | null {
  try {
    return openSync(absPath, READ_FLAGS);
  } catch {
    return null;
  }
}

function provenOpenedSync(rootReal: string, absPath: string, descriptor: number): BigIntStats | null {
  try {
    const opened = fstatSync(descriptor, { bigint: true });
    return isOpenedFileInside(rootReal, absPath, opened) ? opened : null;
  } catch {
    return null;
  }
}

/** Sync twin of `readBytesWithinRoot`. */
export function readBytesWithinRootSync(rootReal: string, absPath: string): FileBytes | null {
  const file = openFileWithinRootSync(rootReal, absPath);
  if (file === null) return null;
  try {
    return { content: readFileSync(file.descriptor), mode: file.mode };
  } catch {
    return null;
  } finally {
    closeQuietlySync(file.descriptor);
  }
}

function closeQuietlySync(descriptor: number): void {
  try {
    closeSync(descriptor);
  } catch {
    // the read already has its answer
  }
}
