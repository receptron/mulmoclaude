import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyState, type TaskExecutionState } from "@receptron/task-scheduler";
import { applyPatches, isOlderThanRecorded, mergeStateMaps, runStatePatch, skipStatePatch, type RunOutcome } from "../../src/scheduler/state-merge.ts";

const EARLY = "2026-12-14T08:00:00.000Z";
const LATE = "2026-12-14T09:00:00.000Z";

const stateAt = (taskId: string, lastRunAt: string | null, over: Partial<TaskExecutionState> = {}): TaskExecutionState => ({
  ...emptyState(taskId),
  lastRunAt,
  ...over,
});

const outcome = (scheduledFor: string, errorMessage: string | null = null): RunOutcome => ({
  scheduledFor,
  durationMs: 7,
  errorMessage,
  success: "success",
  error: "error",
  nextScheduledAt: LATE,
});

test("mergeStateMaps: the file wins for a task it holds, memory fills the rest", () => {
  const memory = new Map([
    ["a", stateAt("a", EARLY)],
    ["b", stateAt("b", EARLY)],
  ]);
  const disk = new Map([["a", stateAt("a", LATE)]]);
  const merged = mergeStateMaps(memory, disk, new Map());
  assert.equal(merged.get("a")?.lastRunAt, LATE);
  assert.equal(merged.get("b")?.lastRunAt, EARLY);
});

test("mergeStateMaps: pending updates are replayed over the file's newer entry, not over the stale one", () => {
  const countRun = (current: TaskExecutionState) => ({ totalRuns: current.totalRuns + 1 });
  const base = stateAt("a", EARLY, { totalRuns: 1 });
  const memory = new Map([["a", stateAt("a", EARLY, { totalRuns: 2 })]]);
  const disk = new Map([["a", stateAt("a", LATE, { totalRuns: 5 })]]);
  const replayed = mergeStateMaps(memory, disk, new Map([["a", { base, patches: [countRun] }]])).get("a");
  assert.deepEqual([replayed?.lastRunAt, replayed?.totalRuns], [LATE, 6]);
  const withoutFile = mergeStateMaps(memory, new Map(), new Map([["a", { base, patches: [countRun, countRun] }]])).get("a");
  assert.equal(withoutFile?.totalRuns, 3);
});

test("applyPatches: applies in order, each seeing the previous result", () => {
  const doubled = applyPatches(stateAt("a", null, { totalRuns: 1 }), [
    (current) => ({ totalRuns: current.totalRuns * 2 }),
    (current) => ({ totalRuns: current.totalRuns + 3 }),
  ]);
  assert.equal(doubled.totalRuns, 5);
  assert.equal(applyPatches(stateAt("a", EARLY), []).lastRunAt, EARLY);
});

test("mergeStateMaps: empty inputs give an empty map, and the inputs are not changed", () => {
  const memory = new Map([["a", stateAt("a", EARLY)]]);
  assert.equal(mergeStateMaps(new Map(), new Map(), new Map()).size, 0);
  mergeStateMaps(memory, new Map([["b", stateAt("b", LATE)]]), new Map([["a", { base: stateAt("a", null), patches: [] }]]));
  assert.deepEqual([...memory.keys()], ["a"]);
});

test("isOlderThanRecorded: only a sure, strictly earlier window counts as older", () => {
  assert.equal(isOlderThanRecorded(stateAt("a", LATE), EARLY), true);
  assert.equal(isOlderThanRecorded(stateAt("a", LATE), LATE), false);
  assert.equal(isOlderThanRecorded(stateAt("a", EARLY), LATE), false);
  assert.equal(isOlderThanRecorded(stateAt("a", null), EARLY), false);
  assert.equal(isOlderThanRecorded(stateAt("a", "not a date"), EARLY), false);
  assert.equal(isOlderThanRecorded(stateAt("a", LATE), "not a date"), false);
  assert.equal(isOlderThanRecorded(stateAt("a", LATE), ""), false);
});

test("runStatePatch: a current run records its window, result and streak", () => {
  const failed = runStatePatch(stateAt("a", EARLY, { totalRuns: 3, consecutiveFailures: 1 }), outcome(LATE, "boom"));
  assert.deepEqual(failed, {
    totalRuns: 4,
    nextScheduledAt: LATE,
    lastRunAt: LATE,
    lastRunResult: "error",
    lastRunDurationMs: 7,
    lastErrorMessage: "boom",
    consecutiveFailures: 2,
  });
  assert.equal(runStatePatch(stateAt("a", null, { consecutiveFailures: 4 }), outcome(EARLY)).consecutiveFailures, 0);
});

test("runStatePatch: a late run is counted but moves nothing else back, next time included", () => {
  const patch = runStatePatch(stateAt("a", LATE, { totalRuns: 5, consecutiveFailures: 2 }), outcome(EARLY, "boom"));
  assert.deepEqual(patch, { totalRuns: 6 });
});

test("skipStatePatch: moves the cursor forward only", () => {
  assert.deepEqual(skipStatePatch(stateAt("a", EARLY), LATE), { lastRunAt: LATE });
  assert.deepEqual(skipStatePatch(stateAt("a", null), EARLY), { lastRunAt: EARLY });
  assert.deepEqual(skipStatePatch(stateAt("a", LATE), EARLY), {});
  assert.deepEqual(skipStatePatch(stateAt("a", LATE), LATE), { lastRunAt: LATE });
});
