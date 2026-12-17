import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";
import { isErrorWithCode } from "../types.js";

export type SmallFileRead = { kind: "absent" } | { kind: "text"; text: string } | { kind: "refused"; reason: string };

// `O_NONBLOCK` so a FIFO opens at once and is refused by `isFile` instead of
// blocking forever; absent on Windows, it falls out of the mask.
function openNonBlocking(filePath: string): number | null {
  try {
    return openSync(filePath, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  } catch (error) {
    if (isErrorWithCode(error) && error.code === "ENOENT") return null;
    throw error;
  }
}

// Sized from the descriptor already open, so a swap between a stat and the read cannot widen it.
function readOpened(handle: number, maxBytes: number): SmallFileRead {
  const stats = fstatSync(handle);
  if (!stats.isFile()) return { kind: "refused", reason: "not a regular file" };
  if (stats.size > maxBytes) return { kind: "refused", reason: `larger than ${maxBytes} bytes` };
  const buffer = Buffer.alloc(stats.size);
  const bytesRead = readSync(handle, buffer, 0, buffer.length, 0);
  if (bytesRead !== stats.size) return { kind: "refused", reason: "changed while being read" };
  return { kind: "text", text: buffer.toString("utf-8") };
}

/** A small regular file's text, read so that it can never block or run away:
 *  absent, its text, or refused (a FIFO, a device, too large, unreadable). */
export function readSmallRegularFile(filePath: string, maxBytes: number): SmallFileRead {
  try {
    const handle = openNonBlocking(filePath);
    if (handle === null) return { kind: "absent" };
    try {
      return readOpened(handle, maxBytes);
    } finally {
      closeSync(handle);
    }
  } catch (error) {
    return { kind: "refused", reason: error instanceof Error ? error.message : String(error) };
  }
}
