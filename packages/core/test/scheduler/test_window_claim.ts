import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { SCHEDULE_TYPES } from "@receptron/task-scheduler";
import { CLAIM_RETENTION_MS, SKILL_CLAIMS_DIR, claimDirName } from "../../src/scheduler/skill-claim.ts";
import type { SchedulerLogger, TaskSchedule } from "../../src/scheduler/task-manager.ts";
import { ONE_DAY_MS, ONE_HOUR_MS, ONE_MINUTE_MS } from "../../src/scheduler/time-units.ts";
import { createWindowClaimer } from "../../src/scheduler/window-claim.ts";

const NINE_AM_MS = Date.UTC(2026, 11, 14, 9, 0);
const HOURLY: TaskSchedule = { type: SCHEDULE_TYPES.interval, intervalMs: ONE_HOUR_MS };
const DAILY_NINE: TaskSchedule = { type: SCHEDULE_TYPES.daily, time: "09:00" };
const TASK = "user.report";

const quiet: SchedulerLogger = { info: () => {}, warn: () => {}, error: () => {} };
const atMs = (epochMs: number): Date => new Date(epochMs);

function withRoot(body: (root: string) => Promise<void>): () => Promise<void> {
  return async () => {
    const root = mkdtempSync(path.join(tmpdir(), "window-claim-"));
    try {
      await body(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };
}

const taskDir = (root: string): string => path.join(root, SKILL_CLAIMS_DIR, claimDirName(TASK));
const claimNames = (root: string): string[] => readdirSync(taskDir(root)).sort();

test(
  "a window runs once, however many ticks land in it, and the next window runs again",
  withRoot(async (root) => {
    const claimer = createWindowClaimer(quiet);
    assert.equal(await claimer.claim(root, TASK, HOURLY, atMs(NINE_AM_MS + 5 * ONE_MINUTE_MS)), true);
    assert.equal(await claimer.claim(root, TASK, HOURLY, atMs(NINE_AM_MS + 50 * ONE_MINUTE_MS)), false);
    assert.equal(await claimer.claim(root, TASK, HOURLY, atMs(NINE_AM_MS + ONE_HOUR_MS)), true);
    assert.deepEqual(claimNames(root), [String(NINE_AM_MS), String(NINE_AM_MS + ONE_HOUR_MS)]);
  }),
);

test(
  "two hosts on one root: only the first claim of a window runs",
  withRoot(async (root) => {
    const first = createWindowClaimer(quiet);
    const second = createWindowClaimer(quiet);
    const results = await Promise.all([
      first.claim(root, TASK, HOURLY, atMs(NINE_AM_MS + ONE_MINUTE_MS)),
      second.claim(root, TASK, HOURLY, atMs(NINE_AM_MS + 2 * ONE_MINUTE_MS)),
    ]);
    assert.deepEqual(results.sort(), [false, true]);
  }),
);

test(
  "a daily task names its window by the day's time, so a tick before it claims the day before",
  withRoot(async (root) => {
    const claimer = createWindowClaimer(quiet);
    assert.equal(await claimer.claim(root, TASK, DAILY_NINE, atMs(NINE_AM_MS + ONE_MINUTE_MS)), true);
    assert.equal(await claimer.claim(root, TASK, DAILY_NINE, atMs(NINE_AM_MS - ONE_MINUTE_MS)), true);
    assert.deepEqual(claimNames(root), [String(NINE_AM_MS - ONE_DAY_MS), String(NINE_AM_MS)].sort());
  }),
);

test(
  "a schedule with no window claims nothing and runs nothing",
  withRoot(async (root) => {
    const claimer = createWindowClaimer(quiet);
    assert.equal(await claimer.claim(root, TASK, { type: SCHEDULE_TYPES.interval, intervalMs: 0 }, atMs(NINE_AM_MS)), false);
    assert.equal(await claimer.claim(root, TASK, { type: SCHEDULE_TYPES.daily, time: "25:00" }, atMs(NINE_AM_MS)), false);
    assert.deepEqual(readdirSync(root), []);
  }),
);

test(
  "logs a window another run already claimed",
  withRoot(async (root) => {
    const infos: unknown[] = [];
    const claimer = createWindowClaimer({ ...quiet, info: (message, data) => infos.push([message, data]) });
    await claimer.claim(root, TASK, HOURLY, atMs(NINE_AM_MS));
    await claimer.claim(root, TASK, HOURLY, atMs(NINE_AM_MS));
    assert.deepEqual(infos, [["window already claimed, not running", { taskId: TASK, windowMs: NINE_AM_MS }]]);
  }),
);

test(
  "prunes claims past retention on a claim, then not again until a day of windows later",
  withRoot(async (root) => {
    const claimer = createWindowClaimer(quiet);
    const stale = (windowMs: number): string => String(windowMs - CLAIM_RETENTION_MS - ONE_HOUR_MS);
    mkdirSync(taskDir(root), { recursive: true });
    writeFileSync(path.join(taskDir(root), stale(NINE_AM_MS)), "");
    await claimer.claim(root, TASK, HOURLY, atMs(NINE_AM_MS));
    assert.deepEqual(claimNames(root), [String(NINE_AM_MS)]);
    writeFileSync(path.join(taskDir(root), stale(NINE_AM_MS)), "");
    await claimer.claim(root, TASK, HOURLY, atMs(NINE_AM_MS + ONE_HOUR_MS));
    assert.ok(claimNames(root).includes(stale(NINE_AM_MS)));
    await claimer.claim(root, TASK, HOURLY, atMs(NINE_AM_MS + ONE_DAY_MS));
    assert.ok(!claimNames(root).includes(stale(NINE_AM_MS)));
  }),
);

test(
  "a linked claim directory is refused, not followed",
  withRoot(async (root) => {
    const elsewhere = mkdtempSync(path.join(tmpdir(), "window-claim-elsewhere-"));
    try {
      mkdirSync(path.dirname(taskDir(root)), { recursive: true });
      symlinkSync(elsewhere, taskDir(root), "dir");
      await assert.rejects(createWindowClaimer(quiet).claim(root, TASK, HOURLY, atMs(NINE_AM_MS)), /not a plain directory/);
      assert.deepEqual(readdirSync(elsewhere), []);
    } finally {
      rmSync(elsewhere, { recursive: true, force: true });
    }
  }),
);

test(
  "an interval that is not whole seconds still names its windows in whole milliseconds, and they are pruned",
  withRoot(async (root) => {
    const claimer = createWindowClaimer(quiet);
    const odd: TaskSchedule = { type: SCHEDULE_TYPES.interval, intervalMs: 64_001 };
    assert.equal(await claimer.claim(root, TASK, odd, atMs(NINE_AM_MS)), true);
    assert.ok(claimNames(root).every((name) => /^\d+$/.test(name)));
    await claimer.claim(root, TASK, odd, atMs(NINE_AM_MS + 10 * ONE_DAY_MS));
    assert.equal(claimNames(root).length, 1);
  }),
);

test(
  "prunes each root on its own cadence when one claimer serves the same task under two roots",
  withRoot(async (first) =>
    withRoot(async (second) => {
      const claimer = createWindowClaimer(quiet);
      const stale = String(NINE_AM_MS - CLAIM_RETENTION_MS - ONE_HOUR_MS);
      [first, second].forEach((root) => {
        mkdirSync(taskDir(root), { recursive: true });
        writeFileSync(path.join(taskDir(root), stale), "");
      });
      await claimer.claim(first, TASK, HOURLY, atMs(NINE_AM_MS));
      await claimer.claim(second, TASK, HOURLY, atMs(NINE_AM_MS));
      assert.deepEqual(claimNames(first), [String(NINE_AM_MS)]);
      assert.deepEqual(claimNames(second), [String(NINE_AM_MS)]);
    })(),
  ),
);

test(
  "two ticks in one window of an interval that is not whole milliseconds claim the same window",
  withRoot(async (root) => {
    const odd: TaskSchedule = { type: SCHEDULE_TYPES.interval, intervalMs: 60_000.1 };
    const boundaryMs = 1_797_239_395_394;
    assert.equal(await createWindowClaimer(quiet).claim(root, TASK, odd, atMs(boundaryMs)), true);
    assert.equal(await createWindowClaimer(quiet).claim(root, TASK, odd, atMs(boundaryMs + 5_000)), false);
    assert.equal(claimNames(root).length, 1);
  }),
);

test(
  "an interval below a millisecond claims each instant once, and two instants as two windows",
  withRoot(async (root) => {
    const tiny: TaskSchedule = { type: SCHEDULE_TYPES.interval, intervalMs: 0.75 };
    const claimer = createWindowClaimer(quiet);
    assert.equal(await claimer.claim(root, TASK, tiny, atMs(1_797_239_395_395)), true);
    assert.equal(await claimer.claim(root, TASK, tiny, atMs(1_797_239_395_396)), true);
    assert.equal(await claimer.claim(root, TASK, tiny, atMs(1_797_239_395_395)), false);
  }),
);
