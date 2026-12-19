import { realpathSync } from "node:fs";
import path from "node:path";
import { withKeyedLock } from "../../utils/keyedLock.js";

const changing = new Map<string, Promise<unknown>>();
const changeCounts = new Map<string, number>();

/** One key per workspace, however its root is spelled (a case-insensitive name, a link to it). */
function workspaceKey(workspaceRoot: string): string {
  try {
    return realpathSync.native(workspaceRoot);
  } catch {
    return path.resolve(workspaceRoot);
  }
}

const bump = (key: string): void => {
  changeCounts.set(key, (changeCounts.get(key) ?? 0) + 1);
};

/** One at a time per workspace for whatever installs, exports or removes a whole collection: an import that picked a slug, an
 *  export reading one, or a delete that archives one, must not see another's half-written folders. */
export function withCollectionChange<T>(workspaceRoot: string, run: () => Promise<T>): Promise<T> {
  return withKeyedLock(changing, workspaceKey(workspaceRoot), run);
}

/** How many times an install or a removal has started or finished in this workspace, in this process. Read before a collection
 *  is loaded, and the same under the lock, it says nothing was installed or removed in between, not even half way. */
export function collectionChangeCount(workspaceRoot: string): number {
  return changeCounts.get(workspaceKey(workspaceRoot)) ?? 0;
}

/** Runs an install or a removal, counted when it starts and when it ends. The caller holds `withCollectionChange`. */
export async function countedCollectionChange<T>(workspaceRoot: string, run: () => Promise<T>): Promise<T> {
  const key = workspaceKey(workspaceRoot);
  bump(key);
  try {
    return await run();
  } finally {
    bump(key);
  }
}
