import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SCHEDULE_TYPES, MISSED_RUN_POLICIES } from "@receptron/task-scheduler";
import { SKILL_CLAIMS_DIR, claimDirName, claimScheduledWindow } from "@mulmoclaude/core/scheduler";
import type { ITaskManager, TaskDefinition } from "../../server/events/task-manager/index.js";
import { registerUserTasks } from "../../server/workspace/skills/user-tasks.js";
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

function writeTasksJson(root: string): void {
  mkdirSync(join(root, "config", "scheduler"), { recursive: true });
  const task = {
    id: "report",
    name: "Report",
    description: "",
    schedule: { type: SCHEDULE_TYPES.interval, intervalMs: ONE_HOUR_MS },
    missedRunPolicy: MISSED_RUN_POLICIES.runOnce,
    enabled: true,
    roleId: "general",
    prompt: "write the report",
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
  const taskManager = recordingTaskManager();
  await registerUserTasks({
    taskManager,
    workspaceRoot: root,
    startChat: async (params) => {
      messages.push(params.message);
      return { kind: "started" };
    },
  });
  return (nowMs) => taskManager.tasks.get(TASK_ID)?.run({ taskId: TASK_ID, now: new Date(nowMs) });
}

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
});
