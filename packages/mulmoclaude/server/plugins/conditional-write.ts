// The compare half of FileOps.writeIf, and the lock that makes compare and write one step for
// every write and delete made through FileOps in this process.

import { createHash } from "node:crypto";
import { lstat, stat } from "node:fs/promises";
import { WriteConflictError, type WriteExpectation } from "gui-chat-protocol";
import { openVerifiedWithinScope, type VerifiedScope } from "@mulmoclaude/core/files";
import { withKeyedLock } from "@mulmoclaude/core/utils";
import { isEnoent } from "../utils/files/safe.js";

const directoryLocks = new Map<string, Promise<unknown>>();

/** Runs `run` alone among the holders of the directory's lock. Keyed by the directory's identity, not by the
 *  file's name: which names are one file (case, Unicode form, trailing dots) depends on the file system. */
export async function withDirectoryLock<T>(directory: string, run: () => Promise<T>): Promise<T> {
  const { dev, ino } = await stat(directory, { bigint: true });
  return withKeyedLock(directoryLocks, `${dev}:${ino}`, run);
}

export const sha256Of = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

export interface ConditionalTarget {
  scope: VerifiedScope;
  /** The file's path relative to the scope root, in host-native form. */
  relative: string;
  /** Where the write lands: the parent's realpath and the file's own name. */
  target: string;
  /** The path as the plugin gave it, for errors. */
  rel: string;
}

async function lstatIfPresent(absPath: string) {
  try {
    return await lstat(absPath);
  } catch (err) {
    if (isEnoent(err)) return null;
    throw err;
  }
}

/** Null when the scope no longer holds the file. */
async function storedSha256({ scope, relative }: ConditionalTarget): Promise<string | null> {
  const handle = await openVerifiedWithinScope(scope, relative);
  if (handle === null) return null;
  try {
    const hash = createHash("sha256");
    const chunks: AsyncIterable<Uint8Array> = handle.createReadStream({ autoClose: false });
    for await (const chunk of chunks) hash.update(chunk);
    return hash.digest("hex");
  } finally {
    await handle.close();
  }
}

/** Throws WriteConflictError unless the stored file is the one `expect` names. Call it holding the directory's lock. */
export async function assertStoredAsExpected(conditional: ConditionalTarget, expect: WriteExpectation): Promise<void> {
  const entry = await lstatIfPresent(conditional.target);
  if (expect === "absent") {
    if (entry !== null) throw new WriteConflictError(conditional.rel);
    return;
  }
  // Reads follow a link and writes replace it, so the hash compared would be another file's.
  if (entry?.isSymbolicLink()) throw new Error(`refusing a conditional write over a link: ${conditional.rel}`);
  if (!entry?.isFile() || (await storedSha256(conditional)) !== expect.sha256) throw new WriteConflictError(conditional.rel);
}
