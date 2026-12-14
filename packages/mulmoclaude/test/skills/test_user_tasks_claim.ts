import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SCHEDULE_TYPES, MISSED_RUN_POLICIES } from "@receptron/task-scheduler";
import { SKILL_CLAIMS_DIR, claimDirName, claimScheduledWindow } from "@mulmoclaude/core/scheduler";
import type { ITaskManager, TaskDefinition } from "../../server/events/task-manager/index.js";
import { refreshUserTasks, registerUserTasks } from "../../server/workspace/skills/user-tasks.js";
import { ONE_HOUR_MS, ONE_SECOND_MS } from "../../server/utils/time.js";

const NINE_AM_MS = Date.UTC(2026, 11, 14, 9, 0);
const TASK_ID = "user.report";

function recordingTaskManager(): ITaskManager & { tasks: Map<string, TaskDefinition> } {
  const tasks = new Map<string, TaskDefinition>();
  return {
    tasks,
    registerTask: (def) => {
      tasks.set(def.id, def);
    },
    removeTask: (taskId) => {
      tasks.delete(taskId);
    },
    updateSchedule: () => true,
    start: () => {},
    stop: () => {},
    tick: async () => {},
    listTasks: () => [],
  };
}

interface TaskEdit {
  prompt?: string;
  intervalMs?: number;
}

function writeTasksJson(root: string, edit: TaskEdit | null = {}): void {
  mkdirSync(join(root, "config", "scheduler"), { recursive: true });
  if (edit === null) {
    writeFileSync(join(root, "config", "scheduler", "tasks.json"), "[]");
    return;
  }
  const task = {
    id: "report",
    name: "Report",
    description: "",
    schedule: { type: SCHEDULE_TYPES.interval, intervalMs: edit.intervalMs ?? ONE_HOUR_MS },
    missedRunPolicy: MISSED_RUN_POLICIES.runOnce,
    enabled: true,
    roleId: "general",
    prompt: edit.prompt ?? "write the report",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
  writeFileSync(join(root, "config", "scheduler", "tasks.json"), JSON.stringify([task]));
}

async function withWorkspace(body: (root: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "usertask-claim-"));
  try {
    writeTasksJson(root);
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

async function registered(root: string, messages: string[]): Promise<(nowMs: number) => Promise<void> | undefined> {
  const run = await registeredDefinition(root, messages);
  return (nowMs) => run?.({ taskId: TASK_ID, now: new Date(nowMs) });
}

async function registeredDefinition(root: string, messages: string[]): Promise<TaskDefinition["run"] | undefined> {
  const taskManager = recordingTaskManager();
  await registerUserTasks({
    taskManager,
    workspaceRoot: root,
    startChat: async (params) => {
      messages.push(params.message);
      return { kind: "started" };
    },
  });
  return taskManager.tasks.get(TASK_ID)?.run;
}

const claimsOf = (root: string): string[] => {
  const dir = join(root, SKILL_CLAIMS_DIR, claimDirName(TASK_ID));
  return existsSync(dir) ? readdirSync(dir) : [];
};

describe("user tasks: one run per window across hosts (#3836)", () => {
  it("runs a window once across ticks in it, claiming it in the workspace, and runs the next one", () =>
    withWorkspace(async (root) => {
      const messages: string[] = [];
      const run = await registered(root, messages);
      await run(NINE_AM_MS + 5 * ONE_SECOND_MS);
      await run(NINE_AM_MS + 50 * ONE_SECOND_MS);
      assert.deepEqual(messages, ["write the report"]);
      await run(NINE_AM_MS + ONE_HOUR_MS);
      assert.equal(messages.length, 2);
      assert.deepEqual(readdirSync(join(root, SKILL_CLAIMS_DIR, claimDirName(TASK_ID))).sort(), [String(NINE_AM_MS), String(NINE_AM_MS + ONE_HOUR_MS)]);
    }));

  it("does not run a window another host already claimed", () =>
    withWorkspace(async (root) => {
      const messages: string[] = [];
      const run = await registered(root, messages);
      assert.equal(await claimScheduledWindow(root, TASK_ID, NINE_AM_MS), true);
      await run(NINE_AM_MS + 5 * ONE_SECOND_MS);
      assert.deepEqual(messages, []);
    }));

  // A tick picks its definitions before it runs them, so one can still hold a definition that a
  // refresh has since removed or changed.
  it("does not claim or run a task removed after the tick picked it", () =>
    withWorkspace(async (root) => {
      const messages: string[] = [];
      const picked = await registeredDefinition(root, messages);
      writeTasksJson(root, null);
      assert.equal(await refreshUserTasks(), 0);
      await picked?.({ taskId: TASK_ID, now: new Date(NINE_AM_MS) });
      assert.deepEqual(messages, []);
      assert.deepEqual(claimsOf(root), []);
    }));

  it("does not run a task whose schedule changed after the tick picked it", () =>
    withWorkspace(async (root) => {
      const messages: string[] = [];
      const picked = await registeredDefinition(root, messages);
      writeTasksJson(root, { intervalMs: 2 * ONE_HOUR_MS });
      await refreshUserTasks();
      await picked?.({ taskId: TASK_ID, now: new Date(NINE_AM_MS) });
      assert.deepEqual(messages, []);
      assert.deepEqual(claimsOf(root), []);
    }));

  it("runs the current prompt when only the prompt changed", () =>
    withWorkspace(async (root) => {
      const messages: string[] = [];
      const picked = await registeredDefinition(root, messages);
      writeTasksJson(root, { prompt: "write the new report" });
      await refreshUserTasks();
      await picked?.({ taskId: TASK_ID, now: new Date(NINE_AM_MS) });
      assert.deepEqual(messages, ["write the new report"]);
    }));

  it("lets a refresh that starts during a claim finish only after the run has started", () =>
    withWorkspace(async (root) => {
      const events: string[] = [];
      const picked = await registeredDefinition(root, events);
      const running = picked?.({ taskId: TASK_ID, now: new Date(NINE_AM_MS) });
      writeTasksJson(root, null);
      const refreshed = refreshUserTasks().then((count) => events.push(`refresh ${count}`));
      await Promise.all([running, refreshed]);
      assert.deepEqual(events, ["write the report", "refresh 0"]);
    }));
});
