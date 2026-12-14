// Two hosts on one workspace save the same `config/scheduler/state.json` (#3835). The adapter
// is one per process, so the other host is played by writing the file directly, as its save would.
import { test, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MISSED_RUN_POLICIES, SCHEDULE_TYPES } from "@receptron/task-scheduler";
import {
  applyScheduleOverride,
  configureScheduler,
  initScheduler,
  getSchedulerLogs,
  getSchedulerTaskState,
  recordExternalRun,
  resetSchedulerForTesting,
  TASK_TRIGGERS,
  type ITaskManager,
  type SystemTaskDef,
} from "../../src/scheduler/index.ts";
import { ONE_HOUR_MS, ONE_MINUTE_MS } from "../../src/scheduler/time-units.ts";
import { liveLockClock } from "../../src/utils/fileLock.ts";

const RUN_AT = "2026-12-14T09:00:00.000Z";
const EVERY_MINUTE = { type: SCHEDULE_TYPES.interval, intervalMs: ONE_MINUTE_MS } as const;
type TaskSchedule = Parameters<typeof recordExternalRun>[0]["schedule"];
const dailyAt = (time: string): TaskSchedule => ({ type: SCHEDULE_TYPES.daily, time });
const utcHourOf = (iso: string | null | undefined): number | null => (iso ? new Date(iso).getUTCHours() : null);

const stubTm: ITaskManager = {
  registerTask: () => {},
  removeTask: () => {},
  updateSchedule: () => true,
  start: () => {},
  stop: () => {},
  tick: async () => {},
  listTasks: () => [],
};

/** Hooks into the injected atomic writer, reset after every test. */
const writer = { failNext: false, sawLock: [] as boolean[], gate: null as Promise<void> | null, onEnter: null as (() => void) | null };
const warnings: string[] = [];
const infoHooks: ((message: string) => void)[] = [];

afterEach(() => {
  resetSchedulerForTesting();
  writer.failNext = false;
  writer.sawLock = [];
  writer.gate = null;
  writer.onEnter = null;
  mock.timers.reset();
  mock.restoreAll();
  warnings.length = 0;
  infoHooks.length = 0;
});

const statePath = (root: string): string => path.join(root, "config", "scheduler", "state.json");
const readStateFile = (root: string): Record<string, { totalRuns: number }> => JSON.parse(readFileSync(statePath(root), "utf-8"));

const lockPath = (root: string): string => `${statePath(root)}.lock`;

function configureFor(root: string): void {
  configureScheduler({
    workspaceRoot: root,
    writeFileAtomic: async (filePath, content) => {
      writer.sawLock.push(existsSync(`${filePath}.lock`));
      writer.onEnter?.();
      if (writer.gate) await writer.gate;
      if (writer.failNext) {
        writer.failNext = false;
        throw new Error("disk full");
      }
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, content);
    },
    log: {
      info: (message) => infoHooks.forEach((hook) => hook(message)),
      warn: (message) => warnings.push(message),
      error: () => {},
    },
  });
}

async function withAdapter(body: (root: string) => Promise<void>, tasks: SystemTaskDef[] = [], before?: (root: string) => void): Promise<void> {
  const root = mkdtempSync(path.join(tmpdir(), "sched-merge-"));
  try {
    before?.(root);
    configureFor(root);
    await initScheduler(stubTm, tasks);
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const recordRun = (taskId: string, errorMessage: string | null = null, scheduledFor: string = RUN_AT, schedule: TaskSchedule = EVERY_MINUTE): Promise<void> =>
  recordExternalRun({
    id: taskId,
    name: taskId,
    schedule,
    scheduledFor,
    startedAt: scheduledFor,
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

test("an update is written while this host holds the lock", () =>
  withAdapter(async (root) => {
    await recordRun("user.locked");
    assert.deepEqual(writer.sawLock, [true]);
    assert.equal(existsSync(lockPath(root)), false);
  }));

test("a failed save drops that update, keeps what was saved, and later saves go on", () =>
  withAdapter(async (root) => {
    await recordRun("user.retry");
    writer.failNext = true;
    await recordRun("user.retry");
    assert.equal(getSchedulerTaskState("user.retry").totalRuns, 1);
    await recordRun("user.other");
    assert.equal(readStateFile(root)["user.retry"]?.totalRuns, 1);
    await recordRun("user.retry");
    assert.equal(readStateFile(root)["user.retry"]?.totalRuns, 2);
  }));
test("a run older than the one the file records is counted without moving the cursor back", () =>
  withAdapter(async () => {
    const later = "2026-12-14T10:00:00.000Z";
    await recordRun("user.late", null, later, dailyAt("02:00"));
    await recordRun("user.late", "boom", RUN_AT, dailyAt("01:00"));
    const state = getSchedulerTaskState("user.late");
    assert.deepEqual([state.lastRunAt, state.lastRunResult, state.totalRuns, state.consecutiveFailures], [later, "success", 2, 0]);
    assert.equal(utcHourOf(state.nextScheduledAt), 2);
  }));

// A factory: applyScheduleOverride rewrites the definition it was given, so tests must not share one.
const skippingTask = (): SystemTaskDef => ({
  id: "system.skipper",
  name: "skipper",
  description: "",
  schedule: { type: SCHEDULE_TYPES.interval, intervalMs: ONE_MINUTE_MS },
  missedRunPolicy: MISSED_RUN_POLICIES.skip,
  run: async () => {},
});

test("a catch-up skip does not rewind a cursor another host moved forward meanwhile", () => {
  const ahead = new Date(Date.now() + ONE_HOUR_MS).toISOString();
  const behind = new Date(Date.now() - ONE_HOUR_MS).toISOString();
  return withAdapter(
    async (root) => {
      assert.equal(JSON.parse(readFileSync(statePath(root), "utf-8"))["system.skipper"].lastRunAt, ahead);
      assert.equal(getSchedulerTaskState("system.skipper").lastRunAt, ahead);
    },
    [skippingTask()],
    (root) => {
      mkdirSync(path.dirname(statePath(root)), { recursive: true });
      writeFileSync(statePath(root), JSON.stringify({ "system.skipper": { taskId: "system.skipper", lastRunAt: behind, totalRuns: 5 } }));
      infoHooks.push((message) => {
        if (message !== "catch-up skipped") return;
        writeFileSync(statePath(root), JSON.stringify({ "system.skipper": { taskId: "system.skipper", lastRunAt: ahead, totalRuns: 5 } }));
      });
    },
  );
});

test("a schedule override goes through the merge and keeps another host's records", () =>
  withAdapter(
    async (root) => {
      await otherHostSaves(root, { "skill.other": { totalRuns: 4 } });
      assert.equal(await applyScheduleOverride("system.skipper", { type: SCHEDULE_TYPES.daily, time: "02:00" }), true);
      assert.deepEqual(Object.keys(readStateFile(root)).sort(), ["skill.other", "system.skipper"]);
      const onDisk = JSON.parse(readFileSync(statePath(root), "utf-8"))["system.skipper"].nextScheduledAt;
      assert.deepEqual([utcHourOf(onDisk), utcHourOf(getSchedulerTaskState("system.skipper").nextScheduledAt)], [2, 2]);
    },
    [skippingTask()],
  ));

const linkSchedulerDir = (root: string): void => {
  const elsewhere = path.join(root, "elsewhere");
  mkdirSync(elsewhere);
  mkdirSync(path.join(root, "config"));
  symlinkSync(elsewhere, path.join(root, "config", "scheduler"));
};

test("updates from one host wait for each other even with no lock to serialise them", { skip: process.platform === "win32" }, () =>
  withAdapter(
    async () => {
      const release: { open?: () => void } = {};
      writer.gate = new Promise<void>((resolve) => (release.open = resolve));
      const firstEntered = new Promise<void>((resolve) => (writer.onEnter = resolve));
      const both = Promise.all([recordRun("user.first"), recordRun("user.second")]);
      try {
        await firstEntered;
        // Give a second, unqueued update every chance to reach the writer too.
        await new Promise((resolve) => setTimeout(resolve, ONE_MINUTE_MS / 600));
        assert.equal(writer.sawLock.length, 1);
      } finally {
        writer.gate = null;
        release.open?.();
        await both;
      }
      assert.equal(writer.sawLock.length, 2);
    },
    [],
    linkSchedulerDir,
  ),
);

/** Holds the lock as another host would and runs `whileHeld` at the waiter's first retry — so it
 *  happens after the waiter found the lock taken, and before it gets it — then releases it. */
async function whileAnotherHostHoldsTheLock(root: string, update: () => Promise<unknown>, whileHeld: () => void): Promise<void> {
  await writeFile(lockPath(root), JSON.stringify({ holder: "another host" }));
  const retried = { once: false };
  mock.method(liveLockClock, "sleep", async () => {
    if (retried.once) return;
    retried.once = true;
    whileHeld();
    await unlink(lockPath(root));
  });
  await update();
  assert.equal(retried.once, true);
}

/** The update starts at 01:59:59 UTC and gets the lock at 02:00:01, so a next time computed before
 *  the wait would be the daily 02:00 just gone. */
async function acrossTheBoundary(root: string, update: () => Promise<unknown>): Promise<void> {
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-14T01:59:59.000Z") });
  await whileAnotherHostHoldsTheLock(root, update, () => mock.timers.setTime(Date.parse("2026-12-14T02:00:01.000Z")));
}

const NEXT_AFTER_BOUNDARY = "2026-12-15T02:00:00.000Z";

test("a run's next time is computed once the lock is ours, not before the wait", () =>
  withAdapter(async (root) => {
    await acrossTheBoundary(root, () => recordRun("user.daily", null, "2026-12-14T01:00:00.000Z", dailyAt("02:00")));
    assert.equal(getSchedulerTaskState("user.daily").nextScheduledAt, NEXT_AFTER_BOUNDARY);
    assert.equal(JSON.parse(readFileSync(statePath(root), "utf-8"))["user.daily"].nextScheduledAt, NEXT_AFTER_BOUNDARY);
    const [logged] = await getSchedulerLogs({ taskId: "user.daily" });
    assert.equal(logged?.completedAt, "2026-12-14T01:59:59.000Z");
  }));

test("an override's next time is computed once the lock is ours, not before the wait", () =>
  withAdapter(
    async (root) => {
      await acrossTheBoundary(root, () => applyScheduleOverride("system.skipper", dailyAt("02:00")));
      assert.equal(getSchedulerTaskState("system.skipper").nextScheduledAt, NEXT_AFTER_BOUNDARY);
      assert.equal(JSON.parse(readFileSync(statePath(root), "utf-8"))["system.skipper"].nextScheduledAt, NEXT_AFTER_BOUNDARY);
    },
    [skippingTask()],
  ));
test("a linked scheduler directory is written through without the lock", { skip: process.platform === "win32" }, () =>
  withAdapter(
    async (root) => {
      await recordRun("user.linked");
      assert.deepEqual(writer.sawLock, [false]);
      assert.ok(warnings.some((message) => message.includes("without the lock")));
      assert.equal(readStateFile(root)["user.linked"]?.totalRuns, 1);
    },
    [],
    linkSchedulerDir,
  ),
);

test("a lock file that is a link is neither followed nor removed", { skip: process.platform === "win32" }, () =>
  withAdapter(async (root) => {
    const outside = path.join(root, "outside.lock");
    writeFileSync(outside, "not ours");
    symlinkSync(outside, lockPath(root));
    await recordRun("user.leaf");
    assert.deepEqual(writer.sawLock, [true]);
    assert.ok(warnings.some((message) => message.includes("without the lock")));
    assert.equal(readFileSync(outside, "utf-8"), "not ours");
  }),
);

test("a failed save never brings stale history back over another host's newer run", () =>
  withAdapter(async (root) => {
    const newer = "2026-12-14T10:00:00.000Z";
    await recordRun("user.x", null, "2026-12-14T08:00:00.000Z");
    writer.failNext = true;
    await recordRun("user.x", null, RUN_AT);
    writeFileSync(statePath(root), JSON.stringify({ "user.x": { taskId: "user.x", lastRunAt: newer, totalRuns: 2 } }));
    writer.failNext = true;
    await recordRun("user.y");
    writeFileSync(statePath(root), "{}");
    await recordRun("user.z");
    const onDisk = JSON.parse(readFileSync(statePath(root), "utf-8"))["user.x"];
    assert.deepEqual([onDisk.lastRunAt, onDisk.totalRuns], [newer, 2]);
    assert.deepEqual([getSchedulerTaskState("user.x").lastRunAt, getSchedulerTaskState("user.x").totalRuns], [newer, 2]);
  }));
test("an uncontested catch-up skip moves the cursor forward", () => {
  const behind = new Date(Date.now() - ONE_HOUR_MS).toISOString();
  return withAdapter(
    async () => {
      const cursor = getSchedulerTaskState("system.skipper").lastRunAt;
      assert.ok(cursor !== null && Date.parse(cursor) > Date.parse(behind));
    },
    [skippingTask()],
    (root) => {
      mkdirSync(path.dirname(statePath(root)), { recursive: true });
      writeFileSync(statePath(root), JSON.stringify({ "system.skipper": { taskId: "system.skipper", lastRunAt: behind, totalRuns: 5 } }));
    },
  );
});

test("the file is read only once the lock is ours: a save made while another host held it survives", () =>
  withAdapter(async (root) => {
    await whileAnotherHostHoldsTheLock(
      root,
      () => recordRun("user.waiter"),
      () => writeFileSync(statePath(root), JSON.stringify({ "skill.during": { taskId: "skill.during", totalRuns: 1 } })),
    );
    assert.deepEqual(Object.keys(readStateFile(root)).sort(), ["skill.during", "user.waiter"]);
  }));
