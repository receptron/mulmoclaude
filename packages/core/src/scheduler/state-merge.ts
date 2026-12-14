// How one host's scheduler state update lands on the state another host may have saved since
// (#3835). Pure: the adapter reads the file, asks these, and writes the answer.
import type { TaskExecutionState } from "@receptron/task-scheduler";

type StateEntries = ReadonlyMap<string, TaskExecutionState>;

export type StatePatchFor = (current: TaskExecutionState) => Partial<TaskExecutionState>;

/** Updates from this host that have not reached the file — their save failed — with the entry
 *  they were first applied to, for when the file does not hold the task. */
export interface PendingUpdates {
  base: TaskExecutionState;
  patches: readonly StatePatchFor[];
}

export const applyPatches = (start: TaskExecutionState, patches: readonly StatePatchFor[]): TaskExecutionState =>
  patches.reduce<TaskExecutionState>((state, patchFor) => ({ ...state, ...patchFor(state) }), start);

/** The file wins for every task it holds — another host may have run it since this one loaded —
 *  and memory fills the rest. A task with updates the file does not have yet gets them replayed,
 *  in order, over the file's entry (or their base when the file lacks the task), so a failed save
 *  neither loses them nor overwrites what another host wrote since. */
export function mergeStateMaps(memory: StateEntries, disk: StateEntries, pending: ReadonlyMap<string, PendingUpdates>): Map<string, TaskExecutionState> {
  const merged = new Map([...memory, ...disk]);
  pending.forEach(({ base, patches }, taskId) => merged.set(taskId, applyPatches(disk.get(taskId) ?? base, patches)));
  return merged;
}

/** True when `candidate` is a window strictly before the one `current` already records. Unparsable
 *  times never count as older, so an update is only held back on a comparison that is sure. */
export function isOlderThanRecorded(current: TaskExecutionState, candidate: string): boolean {
  if (current.lastRunAt === null) return false;
  const recordedMs = Date.parse(current.lastRunAt);
  const candidateMs = Date.parse(candidate);
  return Number.isFinite(recordedMs) && Number.isFinite(candidateMs) && candidateMs < recordedMs;
}

export interface RunOutcome {
  scheduledFor: string;
  durationMs: number;
  errorMessage: string | null;
  success: TaskExecutionState["lastRunResult"];
  error: TaskExecutionState["lastRunResult"];
  nextScheduledAt: string | null;
}

/** A run is always counted. Its window, result, failure streak and next time replace the recorded
 *  ones only when it is not older than the run already recorded — a late run must not move the
 *  cursor back (the next startup would see the windows after it as missed), nor restore the next
 *  time of the schedule it was dispatched under. */
export function runStatePatch(current: TaskExecutionState, run: RunOutcome): Partial<TaskExecutionState> {
  const counted = { totalRuns: current.totalRuns + 1 };
  if (isOlderThanRecorded(current, run.scheduledFor)) return counted;
  const isSuccess = run.errorMessage === null;
  return {
    ...counted,
    nextScheduledAt: run.nextScheduledAt,
    lastRunAt: run.scheduledFor,
    lastRunResult: isSuccess ? run.success : run.error,
    lastRunDurationMs: run.durationMs,
    lastErrorMessage: run.errorMessage,
    consecutiveFailures: isSuccess ? 0 : current.consecutiveFailures + 1,
  };
}

/** A catch-up skip moves the cursor forward only. */
export function skipStatePatch(current: TaskExecutionState, lastWindow: string): Partial<TaskExecutionState> {
  return isOlderThanRecorded(current, lastWindow) ? {} : { lastRunAt: lastWindow };
}
