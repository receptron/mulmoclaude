import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TaskTrigger } from "@receptron/task-scheduler";
import { createSkillScheduler, planSkillTasks, type ScheduledSkillTask, type SkillScheduleSource } from "../../src/scheduler/skill-scheduler.ts";
import type { ITaskManager, TaskDefinition } from "../../src/scheduler/task-manager.ts";
import type { SkillAgent } from "../../src/scheduler/skill-schedule.ts";

const NOOP_LOG = { info: () => {}, warn: () => {}, error: () => {} };
const claudeOnly = (agent: SkillAgent): boolean => agent === "claude";
const anyAgent = (): boolean => true;

const skillMd = (frontmatter: string): string => `---\ndescription: d\n${frontmatter}\n---\nbody\n`;
const source = (taskId: string, frontmatter: string, extra: Partial<SkillScheduleSource> = {}): SkillScheduleSource => ({
  taskId,
  name: taskId.replace(/^skill\./, ""),
  description: "d",
  rawSkillMd: skillMd(frontmatter),
  claimRoot: "/claims",
  ...extra,
});

test("planSkillTasks: a scheduled skill becomes a task carrying its schedule, role, agent and cwd", () => {
  const { tasks, skipped } = planSkillTasks([source("skill.a", "schedule: daily 09:00\nroleId: writer\nagent: codex", { cwd: "/p" })], anyAgent);
  assert.deepEqual(skipped, []);
  assert.deepEqual(tasks, [
    {
      id: "skill.a",
      name: "a",
      description: "d",
      schedule: { type: "daily", time: "09:00" },
      roleId: "writer",
      agent: "codex",
      claimRoot: "/claims",
      cwd: "/p",
    },
  ]);
});

test("planSkillTasks: a skill without a schedule is neither a task nor a skip", () => {
  assert.deepEqual(planSkillTasks([source("skill.a", "roleId: x")], anyAgent), { tasks: [], skipped: [] });
});

test("planSkillTasks: says why each refused schedule was refused", () => {
  const { tasks, skipped } = planSkillTasks(
    [
      source("skill.bad", "schedule: daily 25:00"),
      source("skill.who", "schedule: interval 1h\nagent: grok"),
      source("skill.cdx", "schedule: interval 1h\nagent: codex"),
      source("skill.ok", "schedule: interval 1h"),
      source("skill.ok", "schedule: interval 2h"),
    ],
    claudeOnly,
  );
  assert.deepEqual(
    tasks.map((task) => task.id),
    ["skill.ok"],
  );
  assert.equal(tasks[0]?.schedule.type === "interval" && tasks[0].schedule.intervalMs, 3_600_000);
  assert.deepEqual(
    skipped.map(({ taskId, reason }) => [taskId, reason]),
    [
      ["skill.bad", "invalid-schedule"],
      ["skill.who", "unknown-agent"],
      ["skill.cdx", "agent-not-runnable"],
      ["skill.ok", "duplicate-id"],
    ],
  );
});

test("planSkillTasks: a refused source does not claim its id from a later valid one", () => {
  const { tasks } = planSkillTasks([source("skill.a", "schedule: daily 99:00"), source("skill.a", "schedule: daily 09:00")], anyAgent);
  assert.deepEqual(
    tasks.map((task) => task.schedule),
    [{ type: "daily", time: "09:00" }],
  );
});

function fakeTaskManager(): ITaskManager & { tasks: Map<string, TaskDefinition> } {
  const tasks = new Map<string, TaskDefinition>();
  return {
    tasks,
    registerTask: (def) => {
      if (tasks.has(def.id)) throw new Error(`Task "${def.id}" is already registered`);
      tasks.set(def.id, def);
    },
    removeTask: (taskId) => {
      tasks.delete(taskId);
    },
    updateSchedule: () => false,
    start: () => {},
    stop: () => {},
    tick: async () => {},
    listTasks: () => [],
  };
}

function harness(sources: () => SkillScheduleSource[]) {
  const taskManager = fakeTaskManager();
  const dispatched: [string, TaskTrigger][] = [];
  const scheduler = createSkillScheduler({
    taskManager,
    listSources: async () => sources(),
    canRunAgent: anyAgent,
    dispatch: async (task: ScheduledSkillTask, trigger) => {
      dispatched.push([task.id, trigger]);
    },
    log: NOOP_LOG,
  });
  return { taskManager, dispatched, scheduler };
}

test("refresh replaces the registrations with what the sources say now", async () => {
  let current = [source("skill.a", "schedule: interval 1h"), source("skill.b", "schedule: interval 1h")];
  const { taskManager, scheduler } = harness(() => current);
  assert.equal(await scheduler.refresh(), 2);
  current = [source("skill.b", "schedule: interval 2h")];
  assert.equal(await scheduler.refresh(), 1);
  assert.deepEqual([...taskManager.tasks.keys()], ["skill.b"]);
  assert.deepEqual(
    scheduler.list().map((task) => task.id),
    ["skill.b"],
  );
});

test("overlapping refreshes queue instead of registering an id twice", async () => {
  const { taskManager, scheduler } = harness(() => [source("skill.a", "schedule: interval 1h")]);
  const counts = await Promise.all([scheduler.refresh(), scheduler.refresh(), scheduler.refresh()]);
  assert.deepEqual(counts, [1, 1, 1]);
  assert.equal(taskManager.tasks.size, 1);
});

test("a scheduled run dispatches once per window across two schedulers sharing a claim root", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "skill-sched-"));
  try {
    const sources = () => [source("skill.a", "schedule: interval 1h", { claimRoot: root })];
    const first = harness(sources);
    const second = harness(sources);
    await Promise.all([first.scheduler.refresh(), second.scheduler.refresh()]);
    const now = new Date(Date.UTC(2026, 11, 14, 9, 0, 30));
    const runs = [first, second].map(({ taskManager }) => taskManager.tasks.get("skill.a")?.run({ taskId: "skill.a", now }));
    await Promise.all(runs);
    assert.equal(first.dispatched.length + second.dispatched.length, 1);
    await first.taskManager.tasks.get("skill.a")?.run({ taskId: "skill.a", now: new Date(now.getTime() + 3_600_000) });
    assert.equal(first.dispatched.length + second.dispatched.length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("runNow dispatches a registered skill without a claim, and answers null for an unknown id", async () => {
  const { dispatched, scheduler } = harness(() => [source("skill.a", "schedule: interval 1h")]);
  await scheduler.refresh();
  await scheduler.runNow("skill.a");
  await scheduler.runNow("skill.a");
  assert.deepEqual(dispatched, [
    ["skill.a", "manual"],
    ["skill.a", "manual"],
  ]);
  assert.equal(await scheduler.runNow("skill.none"), null);
});
