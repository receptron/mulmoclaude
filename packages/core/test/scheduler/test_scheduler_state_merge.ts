// Two hosts on one workspace save the same `config/scheduler/state.json` (#3835). The adapter
// is one per process, so the other host is played by writing the file directly, as its save would.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { SCHEDULE_TYPES } from "@receptron/task-scheduler";
import {
  configureScheduler,
  initScheduler,
  getSchedulerTaskState,
  recordExternalRun,
  resetSchedulerForTesting,
  TASK_TRIGGERS,
  type ITaskManager,
} from "../../src/scheduler/index.ts";

const RUN_AT = "2026-12-14T09:00:00.000Z";

const stubTm: ITaskManager = {
  registerTask: () => {},
  removeTask: () => {},
  updateSchedule: () => true,
  start: () => {},
  stop: () => {},
  tick: async () => {},
  listTasks: () => [],
};

afterEach(() => resetSchedulerForTesting());

const statePath = (root: string): string => path.join(root, "config", "scheduler", "state.json");
const readStateFile = (root: string): Record<string, { totalRuns: number }> => JSON.parse(readFileSync(statePath(root), "utf-8"));

async function withAdapter(body: (root: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(path.join(tmpdir(), "sched-merge-"));
  try {
    configureScheduler({
      workspaceRoot: root,
      writeFileAtomic: async (filePath, content) => {
        await mkdir(path.dirname(filePath), { recursive: true });
        await writeFile(filePath, content);
      },
    });
    await initScheduler(stubTm, []);
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const recordRun = (taskId: string, errorMessage: string | null = null): Promise<void> =>
  recordExternalRun({
    id: taskId,
    name: taskId,
    schedule: { type: SCHEDULE_TYPES.interval, intervalMs: 60_000 },
    scheduledFor: RUN_AT,
    startedAt: RUN_AT,
    durationMs: 1,
    trigger: TASK_TRIGGERS.scheduled,
    errorMessage,
  });

// What the other host's whole-map save leaves on disk.
const otherHostSaves = (root: string, states: Record<string, { totalRuns: number; consecutiveFailures?: number }>): Promise<void> =>
  writeFile(statePath(root), JSON.stringify(Object.fromEntries(Object.entries(states).map(([taskId, entry]) => [taskId, { taskId, ...entry }]))));

test("a run keeps the record another host saved after this one loaded the file", () =>
  withAdapter(async (root) => {
    await otherHostSaves(root, { "skill.other": { totalRuns: 3 } });
    await recordRun("user.mine");
    assert.deepEqual(Object.keys(readStateFile(root)).sort(), ["skill.other", "user.mine"]);
    assert.equal(getSchedulerTaskState("skill.other").totalRuns, 3);
  }));

test("counts add up across hosts: a run increments the count the file holds", () =>
  withAdapter(async (root) => {
    await recordRun("user.shared", "boom");
    await otherHostSaves(root, { "user.shared": { totalRuns: 5, consecutiveFailures: 2 } });
    await recordRun("user.shared", "boom");
    const state = getSchedulerTaskState("user.shared");
    assert.deepEqual([state.totalRuns, state.consecutiveFailures], [6, 3]);
    assert.equal(readStateFile(root)["user.shared"]?.totalRuns, 6);
  }));

test("an unreadable state file does not drop the records this host holds", () =>
  withAdapter(async (root) => {
    await recordRun("user.first");
    await writeFile(statePath(root), "{ not json");
    await recordRun("user.second");
    assert.deepEqual(Object.keys(readStateFile(root)).sort(), ["user.first", "user.second"]);
  }));

test("runs recorded at once in one host all reach the file, and the lock is released", () =>
  withAdapter(async (root) => {
    const ids = ["skill.a", "skill.b", "user.c", "user.d"];
    await Promise.all(ids.map((taskId) => recordRun(taskId)));
    assert.deepEqual(Object.keys(readStateFile(root)).sort(), ids);
    assert.equal(existsSync(`${statePath(root)}.lock`), false);
  }));
