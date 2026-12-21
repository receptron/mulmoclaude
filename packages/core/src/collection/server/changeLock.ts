import { lstatSync } from "node:fs";
import path from "node:path";
import { withKeyedLock } from "../../utils/keyedLock.js";
import { realpathSyncOrNull } from "../../files/containment.js";

interface ChangeState {
  changing: Map<string, Promise<unknown>>;
  counts: Map<string, number>;
}

// One per process, not per copy of this module: the ESM and CommonJS builds can both be loaded, and must share it.
const STATE_KEY = Symbol.for("@mulmoclaude/core/collection-change");

const isChangeState = (value: unknown): value is ChangeState =>
  typeof value === "object" && value !== null && "changing" in value && value.changing instanceof Map && "counts" in value && value.counts instanceof Map;

function changeState(): ChangeState {
  const found: unknown = Reflect.get(globalThis, STATE_KEY);
  if (isChangeState(found)) return found;
  const created: ChangeState = { changing: new Map(), counts: new Map() };
  Reflect.set(globalThis, STATE_KEY, created);
  return created;
}

/** One key per workspace, however its root is spelled (a case-insensitive name, a link to it). Only a workspace that is not
 *  there yet is keyed by its spelling: any other failure to resolve it would key one workspace twice, so it is thrown. */
function workspaceKey(workspaceRoot: string): string {
  const resolved = realpathSyncOrNull(workspaceRoot);
  if (resolved !== null) return resolved;
  if (lstatSync(workspaceRoot, { throwIfNoEntry: false }) !== undefined) throw new Error(`${workspaceRoot} cannot be resolved`);
  return path.resolve(workspaceRoot);
}

const bump = (key: string): void => {
  const { counts } = changeState();
  counts.set(key, (counts.get(key) ?? 0) + 1);
};

/** One at a time per workspace for whatever installs, exports or removes a whole collection: an import that picked a slug, an
 *  export reading one, or a delete that archives one, must not see another's half-written folders. Not reentrant: the public
 *  operations that change collections take it themselves, so awaiting one inside it for the same workspace never ends. */
export async function withCollectionChange<T>(workspaceRoot: string, run: () => Promise<T>): Promise<T> {
  return withKeyedLock(changeState().changing, workspaceKey(workspaceRoot), run);
}

/** How many times an install or a removal has started or finished in this workspace, in this process. Read before a collection
 *  is loaded, and the same under the lock, it says nothing was installed or removed in between, not even half way. */
export function collectionChangeCount(workspaceRoot: string): number {
  return changeState().counts.get(workspaceKey(workspaceRoot)) ?? 0;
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
