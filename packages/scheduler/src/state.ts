// Scheduler state persistence. Loads and saves a JSON file mapping
// taskId → TaskExecutionState. Atomic write via tmp + rename so a
// crash mid-write never corrupts the state file.
//
// The I/O layer is thin and injected via `deps` so tests can swap
// it for an in-memory store.

import type { TaskExecutionState } from "./types.js";
import { emptyState } from "./types.js";
import { parseStateFile } from "./state-parse.js";

/** What the persistence layer needs from the host environment. `readFile` must reject a missing
 *  file with an error whose `code` is "ENOENT", as Node's does: that is the only failure read as empty. */
export interface StateDeps {
  readFile: (path: string) => Promise<string>;
  writeFileAtomic: (path: string, content: string) => Promise<void>;
}

export type StateMap = Map<string, TaskExecutionState>;

/** Load state.json → Map. Only a missing file is an empty map: a file that cannot be read, or
 *  holds anything but task entries, rejects, so a caller never saves over history it did not read. */
export async function loadState(filePath: string, deps: StateDeps): Promise<StateMap> {
  const raw = await readStateFile(filePath, deps);
  return raw === null ? new Map() : parseStateFile(raw, filePath);
}

/** The file's text, or null when it does not exist. No separate existence check: Node's
 *  `existsSync` also answers false for a path it failed to look up, which is not "missing". */
async function readStateFile(filePath: string, deps: StateDeps): Promise<string | null> {
  try {
    return await deps.readFile(filePath);
  } catch (err) {
    if (isNotFound(err)) return null;
    throw new Error(`cannot read scheduler state ${filePath}: ${String(err)}`, { cause: err });
  }
}

function isNotFound(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === "ENOENT";
}

/** Save Map → state.json (atomic). */
export async function saveState(filePath: string, states: ReadonlyMap<string, TaskExecutionState>, deps: StateDeps): Promise<void> {
  const obj: Record<string, TaskExecutionState> = {};
  for (const [id, s] of states) {
    obj[id] = s;
  }
  await deps.writeFileAtomic(filePath, JSON.stringify(obj, null, 2));
}

/** Update a single task's state in the map and persist. */
export async function updateAndSave(filePath: string, states: StateMap, taskId: string, patch: Partial<TaskExecutionState>, deps: StateDeps): Promise<void> {
  const current = states.get(taskId) ?? emptyState(taskId);
  states.set(taskId, { ...current, ...patch });
  await saveState(filePath, states, deps);
}
