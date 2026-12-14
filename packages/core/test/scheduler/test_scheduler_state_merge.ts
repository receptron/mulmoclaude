// Two hosts on one workspace save the same `config/scheduler/state.json` (#3835). The adapter
// is one per process, so the other host is played by writing the file directly, as its save would.
import { test, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdir, rename, writeFile, unlink } from "node:fs/promises";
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
  type TaskDefinition,
  type SystemTaskDef,
} from "../../src/scheduler/index.ts";
import { ONE_HOUR_MS, ONE_MINUTE_MS, ONE_SECOND_MS } from "../../src/scheduler/time-units.ts";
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
const writer = { failNext: false, sawLock: [] as boolean[], gate: null as Promise<void> | null, onEnter: null as (() => void) | null, tmpCount: 0 };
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
      // A temp file renamed over the target, as the hosts' writer does: a mode-000 target does not stop it.
      writer.tmpCount += 1;
      const tmpPath = `${filePath}.${process.pid}.${writer.tmpCount}.tmp`;
      await writeFile(tmpPath, content);
      await rename(tmpPath, filePath);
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

// ── A state.json that exists but cannot be read (#3833) ──────────────────────────────

const SAVED = { "system.saved": { taskId: "system.saved", totalRuns: 42 } };
const CORRUPT = '{"system.saved": {"taskId": "system.saved", "totalRuns": 42';
/** Mode bits do not stop a read on Windows, nor for root. */
const modeBitsBlockReads = process.platform !== "win32" && process.getuid?.() !== 0;

function seedState(root: string, content: string): void {
  mkdirSync(path.dirname(statePath(root)), { recursive: true });
  writeFileSync(statePath(root), content);
}

/** Like `withAdapter`, but `body` decides when (and whether) the scheduler starts. */
async function withRoot(body: (root: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(path.join(tmpdir(), "sched-unreadable-"));
  try {
    configureFor(root);
    await body(root);
  } finally {
    if (existsSync(statePath(root))) chmodSync(statePath(root), 0o600);
    rmSync(root, { recursive: true, force: true });
  }
}

test("a state.json that cannot be read stops the scheduler starting, and no run replaces it", { skip: !modeBitsBlockReads }, () =>
  withRoot(async (root) => {
    seedState(root, JSON.stringify(SAVED));
    chmodSync(statePath(root), 0o000);
    await assert.rejects(initScheduler(stubTm, []), /cannot read scheduler state/);
    await recordRun("user.mine");
    chmodSync(statePath(root), 0o600);
    assert.deepEqual(readStateFile(root), SAVED);
    assert.ok(warnings.includes("state persistence failed"));
    await recordRun("user.mine");
    assert.equal(readStateFile(root)["system.saved"]?.totalRuns, 42);
    assert.equal(readStateFile(root)["user.mine"]?.totalRuns, 1);
  }),
);

test("a state.json that is not valid JSON stops the scheduler starting, and is left as it was", () =>
  withRoot(async (root) => {
    seedState(root, CORRUPT);
    await assert.rejects(initScheduler(stubTm, []), /is not valid JSON/);
    await recordRun("user.mine", null, new Date().toISOString());
    assert.equal(readFileSync(statePath(root), "utf-8"), CORRUPT);
    assert.ok(warnings.includes("state persistence failed"));
    // The run itself is still logged: only its state update was refused.
    const [logged] = await getSchedulerLogs({ taskId: "user.mine" });
    assert.equal(logged?.taskId, "user.mine");
  }));

test("when only the read after start-up fails, the run is refused and the saved history stays", () =>
  withRoot(async (root) => {
    seedState(root, JSON.stringify(SAVED));
    await initScheduler(stubTm, []);
    assert.equal(getSchedulerTaskState("system.saved").totalRuns, 42);
    writeFileSync(statePath(root), CORRUPT);
    await recordRun("user.mine");
    assert.equal(readFileSync(statePath(root), "utf-8"), CORRUPT);
    writeFileSync(statePath(root), JSON.stringify(SAVED));
    await recordRun("user.mine");
    assert.equal(readStateFile(root)["system.saved"]?.totalRuns, 42);
    assert.equal(readStateFile(root)["user.mine"]?.totalRuns, 1);
  }));

test("when only the read after start-up is denied, the run is refused and the saved history stays", { skip: !modeBitsBlockReads }, () =>
  withRoot(async (root) => {
    seedState(root, JSON.stringify(SAVED));
    await initScheduler(stubTm, []);
    chmodSync(statePath(root), 0o000);
    await recordRun("user.mine");
    chmodSync(statePath(root), 0o600);
    assert.deepEqual(readStateFile(root), SAVED);
  }),
);

test("a directory where state.json should be stops the scheduler starting, and stays", () =>
  withRoot(async (root) => {
    mkdirSync(statePath(root), { recursive: true });
    await assert.rejects(initScheduler(stubTm, []), /is not a regular file/);
    await recordRun("user.mine");
    assert.ok(warnings.includes("state persistence failed"));
    assert.ok(lstatSync(statePath(root)).isDirectory());
  }));

test("a link at state.json, even a dangling one, is refused rather than read or replaced", { skip: process.platform === "win32" }, () =>
  withRoot(async (root) => {
    mkdirSync(path.dirname(statePath(root)), { recursive: true });
    symlinkSync(path.join(root, "nowhere.json"), statePath(root));
    await assert.rejects(initScheduler(stubTm, []), /is not a regular file/);
    await recordRun("user.mine");
    assert.ok(lstatSync(statePath(root)).isSymbolicLink());
    assert.equal(existsSync(path.join(root, "nowhere.json")), false);
  }),
);

test("a state.json that is not valid UTF-8 is refused, not decoded into colliding task ids", () =>
  withRoot(async (root) => {
    const corruptBytes = Buffer.from('{"user.\xff":{"totalRuns":42},"user.\xfe":{"totalRuns":1}}', "latin1");
    mkdirSync(path.dirname(statePath(root)), { recursive: true });
    writeFileSync(statePath(root), corruptBytes);
    await assert.rejects(initScheduler(stubTm, []), /cannot read scheduler state/);
    await recordRun("user.mine");
    assert.ok(readFileSync(statePath(root)).equals(corruptBytes));
  }));

const blockLogsDir = (root: string): void => {
  mkdirSync(path.join(root, "data", "scheduler"), { recursive: true });
  writeFileSync(path.join(root, "data", "scheduler", "logs"), "not a directory");
};

test("a logs path that cannot be a directory still lets the state load and system tasks run", () =>
  withRoot(async (root) => {
    const lastHour = new Date(Date.now() - ONE_HOUR_MS).toISOString();
    seedState(root, JSON.stringify({ ...SAVED, "system.hourly": { taskId: "system.hourly", lastRunAt: lastHour, totalRuns: 3 } }));
    blockLogsDir(root);
    const ran: string[] = [];
    const registered: string[] = [];
    const recordingTm: ITaskManager = { ...stubTm, registerTask: (task) => registered.push(task.id) };
    const hourly: SystemTaskDef = {
      id: "system.hourly",
      name: "hourly",
      description: "",
      schedule: { type: SCHEDULE_TYPES.interval, intervalMs: ONE_MINUTE_MS },
      missedRunPolicy: MISSED_RUN_POLICIES.runOnce,
      run: async () => {
        ran.push("system.hourly");
      },
    };
    await initScheduler(recordingTm, [hourly]);
    assert.deepEqual(ran, ["system.hourly"]);
    assert.deepEqual(registered, ["system.hourly"]);
    assert.equal(getSchedulerTaskState("system.saved").totalRuns, 42);
    assert.ok(warnings.includes("log persistence failed"));
    await recordRun("user.mine");
    assert.equal(readStateFile(root)["system.saved"]?.totalRuns, 42);
    assert.equal(readStateFile(root)["system.hourly"]?.totalRuns, 4);
    assert.equal(readStateFile(root)["user.mine"]?.totalRuns, 1);
  }));

test("a run recorded before the scheduler starts merges into the saved history", () =>
  withRoot(async (root) => {
    seedState(root, JSON.stringify(SAVED));
    await recordRun("user.mine");
    assert.equal(readStateFile(root)["system.saved"]?.totalRuns, 42);
    assert.equal(readStateFile(root)["user.mine"]?.totalRuns, 1);
  }));

// ── A system task with no starting point (#3842) ─────────────────────────────────────

const SIX_HOURLY = "system.six-hourly";
const sixHourly = (
  run: () => Promise<void> = async () => {},
  schedule: SystemTaskDef["schedule"] = { type: SCHEDULE_TYPES.interval, intervalMs: 6 * ONE_HOUR_MS },
): SystemTaskDef => ({
  id: SIX_HOURLY,
  name: SIX_HOURLY,
  description: "",
  schedule,
  missedRunPolicy: MISSED_RUN_POLICIES.runOnce,
  run,
});
interface SavedEntry {
  lastRunAt?: string | null;
  nextScheduledAt?: string | null;
  totalRuns: number;
  consecutiveFailures?: number;
  lastRunResult?: string | null;
  lastErrorMessage?: string | null;
  lastRunDurationMs?: number | null;
}
/** A task-manager that keeps the run callbacks init registers, so a test can play the first tick. */
const capturingTm = (): { tm: ITaskManager; runs: Map<string, TaskDefinition["run"]> } => {
  const runs = new Map<string, TaskDefinition["run"]>();
  return { tm: { ...stubTm, registerTask: (def) => runs.set(def.id, def.run) }, runs };
};
const savedEntry = (root: string): SavedEntry | undefined =>
  existsSync(statePath(root)) ? JSON.parse(readFileSync(statePath(root), "utf-8"))[SIX_HOURLY] : undefined;
/** Mid-window for a six-hourly task (windows at 00/06/12/18 UTC), so no boundary is near. */
const BOOT = "2026-12-14T04:30:00.000Z";
const HALF_SECOND_MS = ONE_SECOND_MS / 2;
const HALF_MINUTE_MS = ONE_MINUTE_MS / 2;
const SAME_WINDOW = "2026-12-14T04:00:00.000Z";
const NEXT_WINDOW = "2026-12-14T06:00:00.000Z";
const bootAt = (iso: string): void => mock.timers.enable({ apis: ["Date"], now: Date.parse(iso) });

test("a system task with no state gets the boot time as its starting point, under the lock, claiming no run", () => {
  bootAt(BOOT);
  return withAdapter(
    async (root) => {
      const entry = savedEntry(root);
      assert.deepEqual([entry?.lastRunAt, entry?.nextScheduledAt, entry?.totalRuns], [BOOT, NEXT_WINDOW, 0]);
      assert.deepEqual(writer.sawLock, [true]);
    },
    [sixHourly()],
  );
});

test("an entry with no starting point keeps its counts and error history when it gets one", () => {
  bootAt(BOOT);
  return withAdapter(
    async (root) => {
      const entry = savedEntry(root);
      assert.equal(entry?.lastRunAt, BOOT);
      assert.deepEqual(
        [entry?.totalRuns, entry?.consecutiveFailures, entry?.lastRunResult, entry?.lastErrorMessage, entry?.lastRunDurationMs],
        [3, 2, "error", "boom", 5],
      );
    },
    [sixHourly()],
    (root) =>
      seedState(
        root,
        JSON.stringify({
          [SIX_HOURLY]: {
            taskId: SIX_HOURLY,
            lastRunAt: null,
            totalRuns: 3,
            consecutiveFailures: 2,
            lastRunResult: "error",
            lastErrorMessage: "boom",
            lastRunDurationMs: 5,
          },
        }),
      ),
  );
});

test("a task that already has a starting point keeps it, and nothing is written for it", () => {
  bootAt(BOOT);
  return withAdapter(
    async (root) => {
      assert.equal(savedEntry(root)?.lastRunAt, SAME_WINDOW);
      assert.deepEqual(writer.sawLock, []);
    },
    [sixHourly()],
    (root) => seedState(root, JSON.stringify({ [SIX_HOURLY]: { taskId: SIX_HOURLY, lastRunAt: SAME_WINDOW, totalRuns: 2 } })),
  );
});

test("a task whose schedule can never fire gets no starting point to owe windows from once repaired", () => {
  bootAt(BOOT);
  return withAdapter(
    async (root) => {
      assert.equal(savedEntry(root)?.lastRunAt ?? null, null);
    },
    [sixHourly(async () => {}, { type: SCHEDULE_TYPES.interval, intervalMs: 0 })],
  );
});

test("the window missed after the starting point is caught up on the next boot", () =>
  withRoot(async (root) => {
    const run = mock.fn(async () => {});
    bootAt(BOOT);
    await initScheduler(stubTm, [sixHourly(run)]);
    assert.equal(run.mock.callCount(), 0);

    resetSchedulerForTesting();
    configureFor(root);
    mock.timers.setTime(Date.parse(BOOT) + 7 * ONE_HOUR_MS);
    await initScheduler(stubTm, [sixHourly(run)]);
    assert.equal(run.mock.callCount(), 1);
  }));

// The starting point is the boot time, not its window: a schedule shortened after the first boot owes
// nothing from before the task existed, on that boot or the ones after it.
test("a shorter schedule after the first boot owes nothing from before the task existed, on any later boot", () =>
  withRoot(async (root) => {
    const run = mock.fn(async () => {});
    bootAt(BOOT);
    await initScheduler(stubTm, [sixHourly(run)]);
    for (const minutes of [1, 2, 3]) {
      resetSchedulerForTesting();
      configureFor(root);
      mock.timers.setTime(Date.parse(BOOT) + minutes * ONE_MINUTE_MS);
      await initScheduler(stubTm, [sixHourly(run, { type: SCHEDULE_TYPES.interval, intervalMs: 5 * ONE_MINUTE_MS })]);
    }
    assert.equal(run.mock.callCount(), 0);
  }));

// A null cursor carried with an earlier failure: the boot's own window began before the starting point,
// so it is not run, and the first run after it replaces that history with its own result.
test("carried history is replaced by the first run after the starting point, not by a run of the window before it", () =>
  withRoot(async (root) => {
    const run = mock.fn(async () => {});
    const bootedAt = new Date(Date.parse(NEXT_WINDOW) + HALF_SECOND_MS).toISOString();
    bootAt(bootedAt);
    await seedState(
      root,
      JSON.stringify({
        [SIX_HOURLY]: {
          taskId: SIX_HOURLY,
          lastRunAt: null,
          totalRuns: 3,
          consecutiveFailures: 2,
          lastRunResult: "error",
          lastErrorMessage: "boom",
          lastRunDurationMs: 5,
        },
      }),
    );
    const { tm, runs } = capturingTm();
    await initScheduler(tm, [sixHourly(run)]);
    const tick = runs.get(SIX_HOURLY);
    assert.ok(tick, "registered");

    await tick({ taskId: SIX_HOURLY, now: new Date(Date.parse(NEXT_WINDOW) + HALF_MINUTE_MS) });
    assert.equal(run.mock.callCount(), 0);
    assert.deepEqual([savedEntry(root)?.lastRunAt, savedEntry(root)?.totalRuns], [bootedAt, 3]);

    const following = new Date(Date.parse(NEXT_WINDOW) + 6 * ONE_HOUR_MS);
    await tick({ taskId: SIX_HOURLY, now: new Date(following.getTime() + HALF_MINUTE_MS) });
    const entry = savedEntry(root);
    assert.deepEqual(
      [run.mock.callCount(), entry?.lastRunAt, entry?.totalRuns, entry?.lastRunResult, entry?.lastErrorMessage, entry?.consecutiveFailures],
      [1, following.toISOString(), 4, "success", null, 0],
    );
  }));

test("a run another host records while it holds the lock is not overwritten by the starting point", () =>
  withRoot(async (root) => {
    bootAt(BOOT);
    mkdirSync(path.dirname(statePath(root)), { recursive: true });
    await whileAnotherHostHoldsTheLock(
      root,
      () => initScheduler(stubTm, [sixHourly()]),
      () => seedState(root, JSON.stringify({ [SIX_HOURLY]: { taskId: SIX_HOURLY, lastRunAt: SAME_WINDOW, totalRuns: 4 } })),
    );
    assert.equal(savedEntry(root)?.lastRunAt, SAME_WINDOW);
    assert.equal(savedEntry(root)?.totalRuns, 4);
  }));

test("tasks seeded across a boundary share one starting point, so each is owed that boundary — once", () =>
  withRoot(async () => {
    const runA = mock.fn(async () => {});
    const runB = mock.fn(async () => {});
    const justBefore = Date.parse(NEXT_WINDOW) - 1;
    bootAt(new Date(justBefore).toISOString());
    // The first seed's write lands after 06:00; a second task seeded with ITS own instant would start
    // past the boundary and never be owed it.
    writer.onEnter = () => {
      writer.onEnter = null;
      mock.timers.setTime(justBefore + 2);
    };
    const { tm, runs } = capturingTm();
    await initScheduler(tm, [
      { ...sixHourly(runA), id: "system.a" },
      { ...sixHourly(runB), id: "system.b" },
    ]);
    assert.deepEqual([runA.mock.callCount(), runB.mock.callCount()], [1, 1]);

    // The ticker's first tick looks back over the boundary init just caught up: not run again.
    assert.ok(runs.has("system.a") && runs.has("system.b"), "both tasks registered");
    await runs.get("system.a")?.({ taskId: "system.a", now: new Date(Date.parse(NEXT_WINDOW) + HALF_MINUTE_MS) });
    assert.equal(runA.mock.callCount(), 1);
    // A first callback for a LATER window runs: only the caught-up window is held back.
    await runs.get("system.b")?.({ taskId: "system.b", now: new Date(Date.parse(NEXT_WINDOW) + 6 * ONE_HOUR_MS + HALF_MINUTE_MS) });
    assert.equal(runB.mock.callCount(), 2);
  }));

test("a window that began before the starting point is not run by the first tick", () =>
  withRoot(async (root) => {
    const run = mock.fn(async () => {});
    const bootedAt = new Date(Date.parse(NEXT_WINDOW) + HALF_SECOND_MS).toISOString();
    bootAt(bootedAt);
    const { tm, runs } = capturingTm();
    await initScheduler(tm, [sixHourly(run)]);
    const tick = runs.get(SIX_HOURLY);
    assert.ok(tick, "registered");
    await tick({ taskId: SIX_HOURLY, now: new Date(Date.parse(NEXT_WINDOW) + HALF_MINUTE_MS) });
    assert.equal(run.mock.callCount(), 0);
    assert.deepEqual([savedEntry(root)?.lastRunAt, savedEntry(root)?.totalRuns], [bootedAt, 0]);
  }));

const skipping = (run: () => Promise<void>): SystemTaskDef => ({ ...sixHourly(run), missedRunPolicy: MISSED_RUN_POLICIES.skip });

/** Boots a moment before 06:00 and moves the clock past it at the first state write. */
const bootAcrossTheBoundary = (onSecondWrite: () => void = () => {}): void => {
  const justBefore = Date.parse(NEXT_WINDOW) - 1;
  bootAt(new Date(justBefore).toISOString());
  let writes = 0;
  writer.onEnter = () => {
    writes += 1;
    if (writes === 1) mock.timers.setTime(justBefore + 2);
    if (writes === 2) onSecondWrite();
  };
};
const tickJustAfterTheBoundary = new Date(Date.parse(NEXT_WINDOW) + HALF_MINUTE_MS);

test("a boundary crossed while init reads the state file is still owed, and run once", () =>
  withRoot(async () => {
    const run = mock.fn(async () => {});
    const justBefore = Date.parse(NEXT_WINDOW) - 1;
    bootAt(new Date(justBefore).toISOString());
    const { tm, runs } = capturingTm();
    const initialised = initScheduler(tm, [sixHourly(run)]);
    mock.timers.setTime(justBefore + 2);
    await initialised;
    assert.equal(run.mock.callCount(), 1, "caught up by init");
    const tick = runs.get(SIX_HOURLY);
    assert.ok(tick, "registered");
    await tick({ taskId: SIX_HOURLY, now: tickJustAfterTheBoundary });
    assert.equal(run.mock.callCount(), 1);
  }));

// Two hosts on one workspace, booting either side of 06:00: the later one's starting point lands
// before the earlier one reads the file. The earlier host was up for 06:00 and runs it; the later
// one was not and does not.
test("a peer's later starting point does not take a window from a host that was already up for it", () =>
  withRoot(async (root) => {
    const run = mock.fn(async () => {});
    bootAt("2026-12-14T05:59:30.000Z");
    const { tm, runs } = capturingTm();
    const initialised = initScheduler(tm, [sixHourly(run)]);
    const peerStartedAt = new Date(Date.parse(NEXT_WINDOW) + HALF_SECOND_MS).toISOString();
    seedState(root, JSON.stringify({ [SIX_HOURLY]: { taskId: SIX_HOURLY, lastRunAt: peerStartedAt, totalRuns: 0 } }));
    await initialised;
    const tick = runs.get(SIX_HOURLY);
    assert.ok(tick, "registered");
    await tick({ taskId: SIX_HOURLY, now: tickJustAfterTheBoundary });
    assert.equal(run.mock.callCount(), 1);
    assert.deepEqual([savedEntry(root)?.lastRunAt, savedEntry(root)?.totalRuns], [peerStartedAt, 1]);
  }));

test("a window start-up caught up is not run again by the first tick when its save failed", () =>
  withRoot(async (root) => {
    const run = mock.fn(async () => {});
    bootAcrossTheBoundary(() => (writer.failNext = true));
    const { tm, runs } = capturingTm();
    await initScheduler(tm, [sixHourly(run)]);
    assert.equal(run.mock.callCount(), 1);
    assert.ok(warnings.includes("state persistence failed"), "the catch-up's save failed");
    assert.equal(savedEntry(root)?.totalRuns, 0);
    const tick = runs.get(SIX_HOURLY);
    assert.ok(tick, "registered");
    await tick({ taskId: SIX_HOURLY, now: tickJustAfterTheBoundary });
    assert.equal(run.mock.callCount(), 1);
  }));

test("a window start-up chose to skip is not run by the first tick, whether or not the skip was saved", async () => {
  for (const failTheSkip of [false, true]) {
    await withRoot(async (root) => {
      const run = mock.fn(async () => {});
      bootAcrossTheBoundary(() => (writer.failNext = failTheSkip));
      const { tm, runs } = capturingTm();
      await initScheduler(tm, [skipping(run)]);
      assert.equal(warnings.includes("state update failed"), failTheSkip);
      assert.equal(savedEntry(root)?.lastRunAt === NEXT_WINDOW, !failTheSkip, "the skip is on disk only when saved");
      if (!failTheSkip) assert.equal(savedEntry(root)?.nextScheduledAt, "2026-12-14T12:00:00.000Z", "a saved skip moves the next time past it");
      const tick = runs.get(SIX_HOURLY);
      assert.ok(tick, "registered");
      await tick({ taskId: SIX_HOURLY, now: tickJustAfterTheBoundary });
      assert.equal(run.mock.callCount(), 0, `skip saved: ${!failTheSkip}`);
    });
    resetSchedulerForTesting();
    mock.timers.reset();
  }
});

test("a failed starting point is logged, its siblings still get theirs, and the next boot retries it", () =>
  withRoot(async (root) => {
    bootAt(BOOT);
    writer.failNext = true;
    const { tm, runs } = capturingTm();
    const first = { ...sixHourly(), id: "system.first" };
    const second = { ...sixHourly(), id: "system.second" };
    await initScheduler(tm, [first, second]);
    assert.ok(warnings.includes("state update failed"));
    assert.deepEqual([...runs.keys()], ["system.first", "system.second"]);
    const afterFirstBoot = JSON.parse(readFileSync(statePath(root), "utf-8"));
    assert.deepEqual([afterFirstBoot["system.first"], afterFirstBoot["system.second"]?.lastRunAt], [undefined, BOOT]);

    resetSchedulerForTesting();
    configureFor(root);
    mock.timers.setTime(Date.parse(BOOT) + ONE_MINUTE_MS);
    await initScheduler(stubTm, [first, second]);
    const afterSecondBoot = JSON.parse(readFileSync(statePath(root), "utf-8"));
    assert.deepEqual(
      [afterSecondBoot["system.first"]?.lastRunAt, afterSecondBoot["system.second"]?.lastRunAt],
      [new Date(Date.parse(BOOT) + ONE_MINUTE_MS).toISOString(), BOOT],
    );
  }));

test("a catch-up skip that lands on the cursor another host recorded keeps that host's next time", () => {
  const peerNext = "2026-12-14T09:00:00.000Z";
  bootAt(BOOT);
  return withAdapter(
    async (root) => {
      const entry = JSON.parse(readFileSync(statePath(root), "utf-8"))["system.skipper"];
      assert.deepEqual([entry.lastRunAt, entry.nextScheduledAt], [BOOT, peerNext]);
    },
    [skippingTask()],
    (root) => {
      // Ten one-minute windows back, inside the planner's cap, so the skip lands exactly on BOOT.
      const behind = new Date(Date.parse(BOOT) - 10 * ONE_MINUTE_MS).toISOString();
      seedState(root, JSON.stringify({ "system.skipper": { taskId: "system.skipper", lastRunAt: behind, totalRuns: 5 } }));
      infoHooks.push((message) => {
        if (message !== "catch-up skipped") return;
        writeFileSync(
          statePath(root),
          JSON.stringify({ "system.skipper": { taskId: "system.skipper", lastRunAt: BOOT, nextScheduledAt: peerNext, totalRuns: 6 } }),
        );
      });
    },
  );
});

// The clock is frozen on a minute boundary, and the saved run is one minute before it: with the
// run being saved counted, catch-up has no window left; without it, exactly one (WINDOW).
const PREVIOUS_WINDOW = "2026-12-14T09:00:00.000Z";
const WINDOW = "2026-12-14T09:01:00.000Z";

test("a reload while a run is being saved waits for that save, so the run's window is not caught up again", () =>
  withRoot(async (root) => {
    mock.timers.enable({ apis: ["Date"], now: Date.parse(WINDOW) });
    seedState(root, JSON.stringify({ "system.minutely": { taskId: "system.minutely", lastRunAt: PREVIOUS_WINDOW, totalRuns: 3 } }));
    const ran: string[] = [];
    const minutely: SystemTaskDef = {
      id: "system.minutely",
      name: "minutely",
      description: "",
      schedule: EVERY_MINUTE,
      missedRunPolicy: MISSED_RUN_POLICIES.runOnce,
      run: async () => {
        ran.push(new Date().toISOString());
      },
    };
    const release: { open?: () => void } = {};
    writer.gate = new Promise<void>((resolve) => (release.open = resolve));
    const saving = new Promise<void>((resolve) => (writer.onEnter = resolve));
    const run = recordRun("system.minutely", null, WINDOW);
    try {
      await saving;
      writer.onEnter = null;
      const reload = initScheduler(stubTm, [minutely]);
      // Only how likely an unqueued load is to read before the save lands: a queued one waits
      // whatever the delay, so a correct build passes however slow the machine is.
      await new Promise((resolve) => setTimeout(resolve, ONE_MINUTE_MS / 600));
      writer.gate = null;
      release.open?.();
      await Promise.all([run, reload]);
    } finally {
      writer.gate = null;
      release.open?.();
    }
    assert.deepEqual(ran, []);
    assert.equal(readStateFile(root)["system.minutely"]?.totalRuns, 4);
    assert.equal(getSchedulerTaskState("system.minutely").lastRunAt, WINDOW);
  }));
