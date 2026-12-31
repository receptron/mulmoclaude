// The lock every write and delete made through the host's FileOps takes in this process, so that
// FileOps.writeIf's compare and write are one step with respect to them.

import { stat } from "node:fs/promises";
import { withKeyedLock } from "@mulmoclaude/core/utils";

/** Exported for tests, which need to see that a call is waiting. */
export const directoryLocks = new Map<string, Promise<unknown>>();

async function identityOf(directory: string): Promise<string> {
  const { dev, ino } = await stat(directory, { bigint: true });
  return `${dev}:${ino}`;
}

/** Runs `run` alone among the holders of the directory's lock. Keyed by the directory's identity, not by the
 *  file's name: which names are one file (case, Unicode form, trailing dots) depends on the file system.
 *  `assertHeld` throws once another directory has the path, since the lock held is not that one's. It is asked before
 *  `run`; a `run` that takes long before it changes anything asks it again right before the change. */
export async function withDirectoryLock<T>(directory: string, run: (assertHeld: () => Promise<void>) => Promise<T>): Promise<T> {
  const identity = await identityOf(directory);
  const assertHeld = async (): Promise<void> => {
    if ((await identityOf(directory)) !== identity) throw new Error(`refusing to change files in ${directory}: it was replaced by another folder meanwhile`);
  };
  return withKeyedLock(directoryLocks, identity, async () => {
    await assertHeld();
    return run(assertHeld);
  });
}
