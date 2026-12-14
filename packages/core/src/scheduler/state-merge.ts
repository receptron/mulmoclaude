// How one host's scheduler state update lands on the state another host may have saved since
// (#3835). Pure: the adapter reads the file, asks these, and writes the answer.
import type { TaskExecutionState } from "@receptron/task-scheduler";

type StateEntries = ReadonlyMap<string, TaskExecutionState>;

export type StatePatchFor = (current: TaskExecutionState) => Partial<TaskExecutionState>;

/** The file wins for every task it holds — another host may have run it since this one loaded —
 *  and memory fills the rest. Nothing this host failed to save is carried: persistence is best
 *  effort, so an update whose save failed is dropped rather than replayed over newer history. */
export function mergeStateMaps(memory: StateEntries, disk: StateEntries): Map<string, TaskExecutionState> {
  return new Map([...memory, ...disk]);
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

/** A run always adds to `totalRuns`. Its window, result, failure streak and next time replace the
 *  recorded ones only when it is not older than the run already recorded — a late run must not move
 *  the cursor back (the next startup would see the windows after it as missed), nor restore the
 *  next time of the schedule it was dispatched under. */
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

/** True when `window` is at or before the recorded cursor — already run, caught up, skipped, or before
 *  the task's starting point — so a scheduled run for it would repeat or invent one. Unparsable times
 *  never count, so a run is only held back on a comparison that is sure. */
export function isAccountedFor(current: TaskExecutionState, window: string): boolean {
  if (current.lastRunAt === null) return false;
  const recordedMs = Date.parse(current.lastRunAt);
  const windowMs = Date.parse(window);
  return Number.isFinite(recordedMs) && Number.isFinite(windowMs) && windowMs <= recordedMs;
}

/** A catch-up skip moves the cursor forward only; an older skip changes nothing. */
export function skipStatePatch(current: TaskExecutionState, lastWindow: string): Partial<TaskExecutionState> {
  return isOlderThanRecorded(current, lastWindow) ? {} : { lastRunAt: lastWindow };
}
