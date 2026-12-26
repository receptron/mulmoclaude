import path from "node:path";
import { realpathSyncOrNull } from "../../files/containment.js";
import { withKeyedLock } from "../../utils/keyedLock.js";

// One per process, not per copy of this module: the ESM and CommonJS builds can both be loaded, and must share it.
const LOCKS_KEY = Symbol.for("@mulmoclaude/core/collection-record");

const isLockMap = (value: unknown): value is Map<string, Promise<unknown>> => value instanceof Map;

function recordLocks(): Map<string, Promise<unknown>> {
  const found: unknown = Reflect.get(globalThis, LOCKS_KEY);
  if (isLockMap(found)) return found;
  const created = new Map<string, Promise<unknown>>();
  Reflect.set(globalThis, LOCKS_KEY, created);
  return created;
}

/** `dir` with its links resolved, also while its last parts do not exist yet. */
function folderOnDisk(dir: string): string {
  const parent = path.dirname(dir);
  return realpathSyncOrNull(dir) ?? (parent === dir ? dir : path.join(folderOnDisk(parent), path.basename(dir)));
}

/** One at a time per record file, so that a change made from a read cannot write
 *  over what landed in between. Keyed by the folder on disk, which two collections
 *  can share under different names, and without regard to case, which some disks
 *  ignore. Not reentrant. */
export async function withRecordLock<T>(dataDir: string, itemId: string, run: () => Promise<T>): Promise<T> {
  return withKeyedLock(recordLocks(), path.join(folderOnDisk(dataDir), itemId).toLowerCase(), run);
}
