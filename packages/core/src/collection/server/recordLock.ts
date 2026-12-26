import path from "node:path";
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

/** One at a time per record file, so that a change made from a read cannot write
 *  over what landed in between. Keyed by folder, which two collections can share,
 *  and without regard to case, which some disks ignore. Not reentrant. */
export async function withRecordLock<T>(dataDir: string, itemId: string, run: () => Promise<T>): Promise<T> {
  return withKeyedLock(recordLocks(), path.join(dataDir, itemId).toLowerCase(), run);
}
