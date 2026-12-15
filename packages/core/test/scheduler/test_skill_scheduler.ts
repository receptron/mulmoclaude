import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TaskTrigger } from "@receptron/task-scheduler";
import { createSkillScheduler, planSkillTasks, type ScheduledSkillTask, type SkillScheduleSource } from "../../src/scheduler/skill-scheduler.ts";
import { CLAIM_RETENTION_MS, SKILL_CLAIMS_DIR, claimDirName } from "../../src/scheduler/skill-claim.ts";
import type { ITaskManager, TaskDefinition } from "../../src/scheduler/task-manager.ts";
import type { SkillAgent } from "../../src/scheduler/skill-schedule.ts";
import { ONE_DAY_MS, ONE_HOUR_MS, ONE_SECOND_MS } from "../../src/scheduler/time-units.ts";

const NOOP_LOG = { info: () => {}, warn: () => {}, error: () => {} };
const claudeOnly = (agent: SkillAgent): boolean => agent === "claude";
const anyAgent = (): boolean => true;
const NINE_AM_MS = Date.UTC(2026, 11, 14, 9, 0);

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
      source("skill.list", "schedule: interval 1h\nagent: [codex]"),
      source("skill.cdx", "schedule: interval 1h\nagent: codex"),
      source("skill.ok", "schedule: interval 1h"),
      source("skill.ok", "schedule: interval 2h"),
    ],
    claudeOnly,
  );
  assert.deepEqual(
    tasks.map((task) => [task.id, task.schedule]),
    [["skill.ok", { type: "interval", intervalMs: ONE_HOUR_MS }]],
  );
  assert.deepEqual(
    skipped.map(({ taskId, reason }) => [taskId, reason]),
    [
      ["skill.bad", "invalid-schedule"],
      ["skill.who", "unknown-agent"],
      ["skill.list", "unknown-agent"],
      ["skill.cdx", "agent-not-runnable"],
      ["skill.ok", "shadowed"],
    ],
  );
});

test("planSkillTasks: the first source of an id decides it, refused or unscheduled", () => {
  const refused = planSkillTasks([source("skill.a", "schedule: daily 99:00"), source("skill.a", "schedule: daily 09:00")], anyAgent);
  assert.deepEqual(refused.tasks, []);
  const unscheduled = planSkillTasks([source("skill.a", "roleId: x"), source("skill.a", "schedule: daily 09:00")], anyAgent);
  assert.deepEqual(unscheduled.tasks, []);
});

test("planSkillTasks: a cyclic or broken frontmatter affects only its own skill", () => {
  const { tasks, skipped } = planSkillTasks(
    [
      source("skill.cycle", "schedule: interval 1h\nagent: &a [*a]"),
      source("skill.broken", "schedule: [unclosed"),
      source("skill.ok", "schedule: interval 1h"),
    ],
    anyAgent,
  );
  assert.deepEqual(
    tasks.map((task) => task.id),
    ["skill.ok"],
  );
  assert.equal(skipped.find((skip) => skip.taskId === "skill.cycle")?.reason, "unknown-agent");
});

test("planSkillTasks: which skill owns an id does not depend on the agents a host can run", () => {
  const sources = [
    source("skill.a", "schedule: interval 1h\nagent: codex", { cwd: "/workspace" }),
    source("skill.a", "schedule: interval 1h", { cwd: "/user" }),
  ];
  assert.deepEqual(
    planSkillTasks(sources, anyAgent).tasks.map((task) => task.cwd),
    ["/workspace"],
  );
  assert.deepEqual(planSkillTasks(sources, claudeOnly).tasks, []);
});

interface FakeTaskManager extends ITaskManager {
  tasks: Map<string, TaskDefinition>;
}

function fakeTaskManager(): FakeTaskManager {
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

function harness(sources: () => SkillScheduleSource[], options: { canRunAgent?: (agent: SkillAgent) => boolean; taskManager?: FakeTaskManager } = {}) {
  const taskManager = options.taskManager ?? fakeTaskManager();
  const dispatched: [string, SkillAgent, TaskTrigger][] = [];
  const scheduler = createSkillScheduler({
    taskManager,
    listSources: async () => sources(),
    canRunAgent: options.canRunAgent ?? anyAgent,
    dispatch: async (task: ScheduledSkillTask, trigger) => {
      dispatched.push([task.id, task.agent, trigger]);
    },
    log: NOOP_LOG,
  });
  const tick = async (taskId: string, nowMs: number): Promise<void> => {
    await taskManager.tasks.get(taskId)?.run({ taskId, now: new Date(nowMs) });
  };
  return { taskManager, dispatched, scheduler, tick };
}

function withRoot(body: (root: string) => Promise<void>): () => Promise<void> {
  return async () => {
    const root = mkdtempSync(path.join(tmpdir(), "skill-sched-"));
    try {
      await body(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };
}

test("refresh replaces the registrations with what the sources say now", async () => {
  let current = [source("skill.a", "schedule: interval 1h"), source("skill.b", "schedule: interval 1h")];
  const { taskManager, scheduler } = harness(() => current);
  assert.equal(await scheduler.refresh(), 2);
  current = [source("skill.b", "schedule: interval 2h")];
  assert.equal(await scheduler.refresh(), 1);
  assert.deepEqual([...taskManager.tasks.keys()], ["skill.b"]);
  assert.deepEqual(
    scheduler.list().map((task) => [task.id, task.schedule]),
    [["skill.b", { type: "interval", intervalMs: 2 * ONE_HOUR_MS }]],
  );
  assert.deepEqual(taskManager.tasks.get("skill.b")?.schedule, { type: "interval", intervalMs: 2 * ONE_HOUR_MS });
});

function deferred(): { promise: Promise<void>; release: () => void } {
  let release = (): void => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

test("a refresh does not start reading until the one before it has finished", async () => {
  const gate = deferred();
  const reads: string[] = [];
  const scheduler = createSkillScheduler({
    taskManager: fakeTaskManager(),
    listSources: async () => {
      reads.push("start");
      if (reads.length === 1) await gate.promise;
      reads.push("end");
      return [source("skill.a", "schedule: interval 1h")];
    },
    canRunAgent: anyAgent,
    dispatch: async () => undefined,
    log: NOOP_LOG,
  });
  const both = Promise.all([scheduler.refresh(), scheduler.refresh()]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(reads, ["start"]);
  gate.release();
  await both;
  assert.deepEqual(reads, ["start", "end", "start", "end"]);
});

test("a clear queued behind a blocked read wins once the read finishes", async () => {
  const gate = deferred();
  const taskManager = fakeTaskManager();
  const scheduler = createSkillScheduler({
    taskManager,
    listSources: async () => {
      await gate.promise;
      return [source("skill.a", "schedule: interval 1h")];
    },
    canRunAgent: anyAgent,
    dispatch: async () => undefined,
    log: NOOP_LOG,
  });
  const refreshed = scheduler.refresh();
  const cleared = scheduler.clear();
  gate.release();
  await Promise.all([refreshed, cleared]);
  assert.deepEqual(scheduler.list(), []);
  assert.equal(taskManager.tasks.size, 0);
});

test("overlapping refreshes queue instead of registering an id twice", async () => {
  const { taskManager, scheduler } = harness(() => [source("skill.a", "schedule: interval 1h")]);
  const counts = await Promise.all([scheduler.refresh(), scheduler.refresh(), scheduler.refresh()]);
  assert.deepEqual(counts, [1, 1, 1]);
  assert.equal(taskManager.tasks.size, 1);
});

test("a failed read keeps the current registrations, and the next refresh still runs", async () => {
  let failing = false;
  const taskManager = fakeTaskManager();
  const scheduler = createSkillScheduler({
    taskManager,
    listSources: async () => {
      if (failing) throw new Error("scan failed");
      return [source("skill.a", "schedule: interval 1h")];
    },
    canRunAgent: anyAgent,
    dispatch: async () => undefined,
    log: NOOP_LOG,
  });
  await scheduler.refresh();
  failing = true;
  await assert.rejects(scheduler.refresh(), /scan failed/);
  assert.deepEqual([...taskManager.tasks.keys()], ["skill.a"]);
  assert.equal(scheduler.list().length, 1);
  failing = false;
  assert.equal(await scheduler.refresh(), 1);
});

test("an id the task manager already holds is left out, the rest still register", async () => {
  const taskManager = fakeTaskManager();
  taskManager.registerTask({ id: "skill.a", description: "host", schedule: { type: "interval", intervalMs: ONE_HOUR_MS }, run: async () => {} });
  const { scheduler } = harness(() => [source("skill.a", "schedule: interval 1h"), source("skill.b", "schedule: interval 1h")], { taskManager });
  assert.equal(await scheduler.refresh(), 1);
  assert.deepEqual(
    scheduler.list().map((task) => task.id),
    ["skill.b"],
  );
  assert.equal(taskManager.tasks.get("skill.a")?.description, "host");
});

test("clear unregisters every skill task", async () => {
  const { taskManager, scheduler } = harness(() => [source("skill.a", "schedule: interval 1h")]);
  await scheduler.refresh();
  await scheduler.clear();
  assert.equal(taskManager.tasks.size, 0);
  assert.deepEqual(scheduler.list(), []);
});

test(
  "a definition picked before a refresh runs the skill as it is now, not as it was",
  withRoot(async (root) => {
    let agentLine = "";
    const { taskManager, dispatched, scheduler } = harness(() => [source("skill.a", `schedule: interval 1h${agentLine}`, { claimRoot: root })], {
      canRunAgent: claudeOnly,
    });
    await scheduler.refresh();
    const picked = taskManager.tasks.get("skill.a");
    agentLine = "\nagent: codex";
    await scheduler.refresh();
    await picked?.run({ taskId: "skill.a", now: new Date(NINE_AM_MS) });
    assert.deepEqual(dispatched, []);
    assert.equal(existsSync(path.join(root, SKILL_CLAIMS_DIR)), false);
  }),
);

test(
  "a refresh waits for a claim in progress: the claimed window starts before the swap",
  withRoot(async (root) => {
    let agentLine = "";
    const events: string[] = [];
    const taskManager = fakeTaskManager();
    const scheduler = createSkillScheduler({
      taskManager,
      listSources: async () => [source("skill.a", `schedule: interval 1h${agentLine}`, { claimRoot: root })],
      canRunAgent: claudeOnly,
      dispatch: async (task) => {
        events.push(`dispatch ${task.agent}`);
      },
      log: NOOP_LOG,
    });
    await scheduler.refresh();
    const running = taskManager.tasks.get("skill.a")?.run({ taskId: "skill.a", now: new Date(NINE_AM_MS) });
    agentLine = "\nagent: codex";
    const refreshed = scheduler.refresh().then(() => events.push("swapped"));
    await Promise.all([running, refreshed]);
    assert.deepEqual(events, ["dispatch claude", "swapped"]);
    assert.deepEqual(scheduler.list(), []);
  }),
);

test(
  "a tick that picked a schedule since changed does not run the new one early",
  withRoot(async (root) => {
    let time = "09:00";
    const { taskManager, dispatched, scheduler } = harness(() => [source("skill.a", `schedule: daily ${time}`, { claimRoot: root })]);
    await scheduler.refresh();
    const picked = taskManager.tasks.get("skill.a");
    time = "17:00";
    await scheduler.refresh();
    await picked?.run({ taskId: "skill.a", now: new Date(NINE_AM_MS) });
    assert.deepEqual(dispatched, []);
    assert.equal(existsSync(path.join(root, SKILL_CLAIMS_DIR)), false);
  }),
);

test(
  "a tick that picked an interval since changed does not run the new one early",
  withRoot(async (root) => {
    let every = "1h";
    const { taskManager, dispatched, scheduler } = harness(() => [source("skill.a", `schedule: interval ${every}`, { claimRoot: root })]);
    await scheduler.refresh();
    const picked = taskManager.tasks.get("skill.a");
    every = "2h";
    await scheduler.refresh();
    await picked?.run({ taskId: "skill.a", now: new Date(NINE_AM_MS + ONE_HOUR_MS) });
    assert.deepEqual(dispatched, []);
  }),
);

test(
  "a tick on an unchanged schedule runs the skill as it is now, not as it was picked",
  withRoot(async (root) => {
    let agentLine = "";
    const { taskManager, dispatched, scheduler } = harness(() => [source("skill.a", `schedule: interval 1h${agentLine}`, { claimRoot: root })]);
    await scheduler.refresh();
    const picked = taskManager.tasks.get("skill.a");
    agentLine = "\nagent: codex";
    await scheduler.refresh();
    await picked?.run({ taskId: "skill.a", now: new Date(NINE_AM_MS) });
    assert.deepEqual(dispatched, [["skill.a", "codex", "scheduled"]]);
  }),
);

// Holding the barrier until the dispatch settles deadlocks this test. The timeout turns that into a
// failure only while the event loop still turns; a microtask loop starves the timer and hangs instead.
const DEADLOCK_TIMEOUT_MS = 10 * ONE_SECOND_MS;

test(
  "a dispatch that has started but not settled does not hold up a refresh or a clear",
  { timeout: DEADLOCK_TIMEOUT_MS },
  withRoot(async (root) => {
    const gate = deferred();
    let agentLine = "";
    const taskManager = fakeTaskManager();
    const scheduler = createSkillScheduler({
      taskManager,
      listSources: async () => [source("skill.a", `schedule: interval 1h${agentLine}`, { claimRoot: root })],
      canRunAgent: anyAgent,
      dispatch: () => gate.promise,
      log: NOOP_LOG,
    });
    await scheduler.refresh();
    const running = taskManager.tasks.get("skill.a")?.run({ taskId: "skill.a", now: new Date(NINE_AM_MS) });
    await new Promise((resolve) => setImmediate(resolve));
    agentLine = "\nagent: codex";
    assert.equal(await scheduler.refresh(), 1);
    await scheduler.clear();
    assert.deepEqual(scheduler.list(), []);
    gate.release();
    await running;
  }),
);

test(
  "a tick picked before a refresh that changed nothing still runs",
  withRoot(async (root) => {
    const { taskManager, dispatched, scheduler } = harness(() => [source("skill.a", "schedule: daily 09:00", { claimRoot: root })]);
    await scheduler.refresh();
    const picked = taskManager.tasks.get("skill.a");
    await scheduler.refresh();
    await picked?.run({ taskId: "skill.a", now: new Date(NINE_AM_MS) });
    assert.deepEqual(dispatched, [["skill.a", "claude", "scheduled"]]);
  }),
);

test(
  "two schedulers sharing a claim root run each window once, keyed by the window not the tick time",
  withRoot(async (root) => {
    const sources = () => [
      source("skill.hourly", "schedule: interval 1h", { claimRoot: root }),
      source("skill.daily", "schedule: daily 09:00", { claimRoot: root }),
    ];
    const first = harness(sources);
    const second = harness(sources);
    await Promise.all([first.scheduler.refresh(), second.scheduler.refresh()]);
    const total = (taskId: string) => [...first.dispatched, ...second.dispatched].filter(([dispatchedId]) => dispatchedId === taskId).length;

    await Promise.all([first.tick("skill.hourly", NINE_AM_MS + 5 * ONE_SECOND_MS), second.tick("skill.hourly", NINE_AM_MS + 50 * ONE_SECOND_MS)]);
    await first.tick("skill.hourly", NINE_AM_MS + 59 * 60 * ONE_SECOND_MS);
    assert.equal(total("skill.hourly"), 1);
    assert.deepEqual(readdirSync(path.join(root, SKILL_CLAIMS_DIR, claimDirName("skill.hourly"))), [String(NINE_AM_MS)]);
    await second.tick("skill.hourly", NINE_AM_MS + ONE_HOUR_MS);
    assert.equal(total("skill.hourly"), 2);

    await first.tick("skill.daily", NINE_AM_MS + 30 * ONE_SECOND_MS);
    await second.tick("skill.daily", NINE_AM_MS + 3 * ONE_HOUR_MS);
    assert.equal(total("skill.daily"), 1);
    await second.tick("skill.daily", NINE_AM_MS + ONE_DAY_MS);
    assert.equal(total("skill.daily"), 2);
  }),
);

test(
  "the once-a-day prune is counted per task",
  withRoot(async (root) => {
    const { scheduler, tick } = harness(() => [
      source("skill.a", "schedule: interval 1h", { claimRoot: root }),
      source("skill.b", "schedule: interval 1h", { claimRoot: root }),
    ]);
    await scheduler.refresh();
    await tick("skill.a", NINE_AM_MS);
    const dirB = path.join(root, SKILL_CLAIMS_DIR, claimDirName("skill.b"));
    mkdirSync(dirB, { recursive: true });
    const stale = String(NINE_AM_MS - CLAIM_RETENTION_MS - ONE_HOUR_MS);
    writeFileSync(path.join(dirB, stale), "");
    await tick("skill.b", NINE_AM_MS + ONE_HOUR_MS);
    assert.equal(readdirSync(dirB).includes(stale), false);
  }),
);

test(
  "old claims are pruned on a claim, at most once a day per task",
  withRoot(async (root) => {
    const { scheduler, tick } = harness(() => [source("skill.a", "schedule: interval 1h", { claimRoot: root })]);
    await scheduler.refresh();
    const dir = path.join(root, SKILL_CLAIMS_DIR, claimDirName("skill.a"));
    const staleFor = (windowMs: number) => String(windowMs - CLAIM_RETENTION_MS - ONE_HOUR_MS);
    await tick("skill.a", NINE_AM_MS);
    writeFileSync(path.join(dir, staleFor(NINE_AM_MS)), "");
    await tick("skill.a", NINE_AM_MS + ONE_HOUR_MS);
    assert.ok(readdirSync(dir).includes(staleFor(NINE_AM_MS)));
    await tick("skill.a", NINE_AM_MS + ONE_DAY_MS);
    assert.equal(readdirSync(dir).includes(staleFor(NINE_AM_MS)), false);
  }),
);

test(
  "runNow dispatches a registered skill without a claim, and answers null for an unknown id",
  withRoot(async (root) => {
    const { dispatched, scheduler } = harness(() => [source("skill.a", "schedule: interval 1h", { claimRoot: root })]);
    await scheduler.refresh();
    await scheduler.runNow("skill.a");
    await scheduler.runNow("skill.a");
    assert.deepEqual(dispatched, [
      ["skill.a", "claude", "manual"],
      ["skill.a", "claude", "manual"],
    ]);
    assert.equal(existsSync(path.join(root, SKILL_CLAIMS_DIR)), false);
    assert.equal(await scheduler.runNow("skill.none"), null);
  }),
);

test(
  "a failed dispatch is rethrown to the tick, and the window stays claimed",
  withRoot(async (root) => {
    const taskManager = fakeTaskManager();
    const scheduler = createSkillScheduler({
      taskManager,
      listSources: async () => [source("skill.a", "schedule: interval 1h", { claimRoot: root })],
      canRunAgent: anyAgent,
      dispatch: async () => {
        throw new Error("spawn failed");
      },
      log: NOOP_LOG,
    });
    await scheduler.refresh();
    await assert.rejects(taskManager.tasks.get("skill.a")?.run({ taskId: "skill.a", now: new Date(NINE_AM_MS) }) ?? Promise.resolve(), /spawn failed/);
    assert.deepEqual(readdirSync(path.join(root, SKILL_CLAIMS_DIR, claimDirName("skill.a"))), [String(NINE_AM_MS)]);
  }),
);
