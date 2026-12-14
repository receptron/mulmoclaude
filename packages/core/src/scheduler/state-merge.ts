// How one host's scheduler state update lands on the state another host may have saved since
// (#3835). Pure: the adapter reads the file, asks these, and writes the answer.
import type { TaskExecutionState } from "@receptron/task-scheduler";

type StateEntries = ReadonlyMap<string, TaskExecutionState>;

/** The file wins for every task it holds — another host may have run it since this one loaded —
 *  except a task whose last save from here failed: the file does not have that update yet. */
export function mergeStateMaps(memory: StateEntries, disk: StateEntries, unsaved: ReadonlySet<string>): Map<string, TaskExecutionState> {
  const merged = new Map([...memory, ...disk]);
  unsaved.forEach((taskId) => {
    const pending = memory.get(taskId);
    if (pending) merged.set(taskId, pending);
  });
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

/** A run is always counted. Its window, result and failure streak replace the recorded ones only
 *  when it is not older than the run already recorded — a late run must not move the cursor back,
 *  or the next startup sees the windows after it as missed. */
export function runStatePatch(current: TaskExecutionState, run: RunOutcome): Partial<TaskExecutionState> {
  const counted = { totalRuns: current.totalRuns + 1, nextScheduledAt: run.nextScheduledAt };
  if (isOlderThanRecorded(current, run.scheduledFor)) return counted;
  const isSuccess = run.errorMessage === null;
  return {
    ...counted,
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
