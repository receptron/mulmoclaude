// The lock every write and delete made through the host's FileOps takes in this process, so that
// FileOps.writeIf's compare and write are one step with respect to them.

import { stat } from "node:fs/promises";
import { withKeyedLock } from "@mulmoclaude/core/utils";

const directoryLocks = new Map<string, Promise<unknown>>();

async function identityOf(directory: string): Promise<string> {
  const { dev, ino } = await stat(directory, { bigint: true });
  return `${dev}:${ino}`;
}

/** Runs `run` alone among the holders of the directory's lock. Keyed by the directory's identity, not by the
 *  file's name: which names are one file (case, Unicode form, trailing dots) depends on the file system.
 *  Throws when another directory has taken the path's place while this waited: the lock held is not that one's. */
export async function withDirectoryLock<T>(directory: string, run: () => Promise<T>): Promise<T> {
  const identity = await identityOf(directory);
  return withKeyedLock(directoryLocks, identity, async () => {
    if ((await identityOf(directory)) !== identity) throw new Error(`refusing to change files in ${directory}: it was replaced by another folder meanwhile`);
    return run();
  });
}
