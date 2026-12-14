// Register skills that ask for a schedule, and keep the registrations in step
// with the skills on disk. The host says which skills exist and where each runs
// (`listSources`), which agents it can start (`canRunAgent`) and how to start a
// chat (`dispatch`); this module owns the parsing, the task ids' life cycle and
// the cross-host claim, so two hosts reading the same skills agree on all three.

import { TASK_TRIGGERS, type TaskTrigger } from "@receptron/task-scheduler";
import { latestWindowAtOrBefore } from "./schedule-window.js";
import { claimScheduledWindow, pruneClaims } from "./skill-claim.js";
import { readSkillScheduleMeta, type SkillAgent } from "./skill-schedule.js";
import type { ITaskManager, SchedulerLogger, TaskRunContext, TaskSchedule } from "./task-manager.js";

/** One skill as the host found it. Earlier sources win a repeated `taskId`. */
export interface SkillScheduleSource {
  /** Task-manager id, also the state / log key: `skill.<name>` for the workspace. */
  taskId: string;
  name: string;
  description: string;
  rawSkillMd: string;
  /** Where this task's window claims live; the same for every host that may run it. */
  claimRoot: string;
  /** Opaque to core: where the host starts the chat (a project directory). */
  cwd?: string;
}

export interface ScheduledSkillTask {
  id: string;
  name: string;
  description: string;
  schedule: TaskSchedule;
  roleId: string | null;
  agent: SkillAgent;
  claimRoot: string;
  cwd?: string;
}

export interface SkippedSkillSchedule {
  taskId: string;
  reason: "invalid-schedule" | "unknown-agent" | "agent-not-runnable" | "duplicate-id";
  detail: string;
}

/** Which sources become tasks, and why the rest do not. Pure. */
export function planSkillTasks(
  sources: readonly SkillScheduleSource[],
  canRunAgent: (agent: SkillAgent) => boolean,
): { tasks: ScheduledSkillTask[]; skipped: SkippedSkillSchedule[] } {
  const tasks: ScheduledSkillTask[] = [];
  const skipped: SkippedSkillSchedule[] = [];
  const taken = new Set<string>();
  for (const source of sources) {
    const outcome = planOne(source, canRunAgent, taken);
    if (outcome === null) continue;
    if ("reason" in outcome) skipped.push(outcome);
    else {
      taken.add(outcome.id);
      tasks.push(outcome);
    }
  }
  return { tasks, skipped };
}

function planOne(
  source: SkillScheduleSource,
  canRunAgent: (agent: SkillAgent) => boolean,
  taken: ReadonlySet<string>,
): ScheduledSkillTask | SkippedSkillSchedule | null {
  const meta = readSkillScheduleMeta(source.rawSkillMd);
  if (meta === null) return null;
  const { taskId } = source;
  if (meta.schedule === null) return { taskId, reason: "invalid-schedule", detail: meta.scheduleRaw };
  if (meta.agent === null) return { taskId, reason: "unknown-agent", detail: meta.agentRaw ?? "" };
  if (!canRunAgent(meta.agent)) return { taskId, reason: "agent-not-runnable", detail: meta.agent };
  if (taken.has(taskId)) return { taskId, reason: "duplicate-id", detail: taskId };
  const { name, description, claimRoot, cwd } = source;
  return { id: taskId, name, description, schedule: meta.schedule, roleId: meta.roleId, agent: meta.agent, claimRoot, ...(cwd === undefined ? {} : { cwd }) };
}

export interface SkillSchedulerDeps<DispatchResult = unknown> {
  taskManager: ITaskManager;
  listSources: () => Promise<SkillScheduleSource[]>;
  canRunAgent: (agent: SkillAgent) => boolean;
  /** Start the skill's chat and record the run. Throws on a failed dispatch. */
  dispatch: (task: ScheduledSkillTask, trigger: TaskTrigger) => Promise<DispatchResult>;
  log: SchedulerLogger;
}

export interface SkillScheduler<DispatchResult = unknown> {
  /** Re-read the sources and replace the registrations. Serialised: overlapping calls queue. */
  refresh: () => Promise<number>;
  list: () => ScheduledSkillTask[];
  /** Run a registered skill now, without a claim (a person asked for it). Null when unknown. */
  runNow: (taskId: string) => Promise<DispatchResult | null>;
}

export function createSkillScheduler<DispatchResult>(deps: SkillSchedulerDeps<DispatchResult>): SkillScheduler<DispatchResult> {
  let registered = new Map<string, ScheduledSkillTask>();
  let queue: Promise<number> = Promise.resolve(0);

  const replace = async (): Promise<number> => {
    registered.forEach((_task, taskId) => deps.taskManager.removeTask(taskId));
    const previousCount = registered.size;
    registered = new Map();
    const { tasks, skipped } = planSkillTasks(await deps.listSources(), deps.canRunAgent);
    skipped.forEach((skip) => deps.log.warn("skill schedule not registered", { ...skip }));
    tasks.forEach((task) => {
      deps.taskManager.registerTask({ id: task.id, description: task.description, schedule: task.schedule, run: (ctx) => runClaimed(deps, task, ctx) });
      registered.set(task.id, task);
    });
    if (previousCount > 0 || registered.size > 0) deps.log.info("skill schedules refreshed", { previous: previousCount, current: registered.size });
    return registered.size;
  };

  return {
    refresh: () => {
      queue = queue.then(replace, replace);
      return queue;
    },
    list: () => [...registered.values()],
    runNow: async (taskId) => {
      const task = registered.get(taskId);
      return task ? deps.dispatch(task, TASK_TRIGGERS.manual) : null;
    },
  };
}

async function runClaimed<DispatchResult>(deps: SkillSchedulerDeps<DispatchResult>, task: ScheduledSkillTask, ctx: TaskRunContext): Promise<void> {
  const windowMs = latestWindowAtOrBefore(task.schedule, ctx.now.getTime());
  if (windowMs === null) return;
  if (!(await claimScheduledWindow(task.claimRoot, task.id, windowMs))) {
    deps.log.info("skill window already claimed, not running", { taskId: task.id, windowMs });
    return;
  }
  await pruneClaims(task.claimRoot, task.id, windowMs);
  await deps.dispatch(task, TASK_TRIGGERS.scheduled);
}
