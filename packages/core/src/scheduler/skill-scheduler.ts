// Register skills that ask for a schedule, and keep the registrations in step
// with the skills on disk. The host says which skills exist and where each runs
// (`listSources`), which agents it can start (`canRunAgent`) and how to start a
// chat (`dispatch`); this module owns the parsing, the task ids' life cycle and
// the cross-host claim, so two hosts reading the same skills agree on all three.

import { SCHEDULE_TYPES, TASK_TRIGGERS, type TaskTrigger } from "@receptron/task-scheduler";
import { latestWindowAtOrBefore } from "./schedule-window.js";
import { claimScheduledWindow, pruneClaims } from "./skill-claim.js";
import { readSkillScheduleMeta, type SkillAgent } from "./skill-schedule.js";
import type { ITaskManager, SchedulerLogger, TaskRunContext, TaskSchedule } from "./task-manager.js";
import { ONE_DAY_MS } from "./time-units.js";

/** One skill as the host found it, already in precedence order: the first source
 *  of a `taskId` decides it, whether or not it is scheduled or runnable here. */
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
  reason: "invalid-schedule" | "unknown-agent" | "agent-not-runnable" | "shadowed" | "id-in-use";
  detail: string;
}

type CanRunAgent = (agent: SkillAgent) => boolean;

/** Which sources become tasks, and why the rest do not. Pure.
 *
 *  Precedence is settled before eligibility, so a host's set of agents never
 *  changes WHICH skill owns an id — only whether that skill runs here. */
export function planSkillTasks(
  sources: readonly SkillScheduleSource[],
  canRunAgent: CanRunAgent,
): { tasks: ScheduledSkillTask[]; skipped: SkippedSkillSchedule[] } {
  const tasks: ScheduledSkillTask[] = [];
  const skipped: SkippedSkillSchedule[] = [];
  const decided = new Set<string>();
  sources.forEach((source) => {
    const outcome = planOne(source, canRunAgent, decided.has(source.taskId));
    decided.add(source.taskId);
    if (outcome === null) return;
    if ("reason" in outcome) skipped.push(outcome);
    else tasks.push(outcome);
  });
  return { tasks, skipped };
}

function planOne(source: SkillScheduleSource, canRunAgent: CanRunAgent, shadowed: boolean): ScheduledSkillTask | SkippedSkillSchedule | null {
  const meta = readSkillScheduleMeta(source.rawSkillMd);
  if (meta === null) return null;
  const { taskId } = source;
  if (shadowed) return { taskId, reason: "shadowed", detail: taskId };
  if (meta.schedule === null) return { taskId, reason: "invalid-schedule", detail: meta.scheduleRaw };
  if (meta.agent === null) return { taskId, reason: "unknown-agent", detail: meta.agentRaw ?? "" };
  if (!canRunAgent(meta.agent)) return { taskId, reason: "agent-not-runnable", detail: meta.agent };
  const { name, description, claimRoot, cwd } = source;
  return { id: taskId, name, description, schedule: meta.schedule, roleId: meta.roleId, agent: meta.agent, claimRoot, ...(cwd === undefined ? {} : { cwd }) };
}

export interface SkillSchedulerDeps<DispatchResult = unknown> {
  taskManager: ITaskManager;
  listSources: () => Promise<SkillScheduleSource[]>;
  canRunAgent: CanRunAgent;
  /** Start the skill's chat and record the run. Throws on a failed dispatch.
   *  Resolve once the chat has STARTED, not when it ends: the tick that called it
   *  waits for it, and the task manager runs no other tick meanwhile. */
  dispatch: (task: ScheduledSkillTask, trigger: TaskTrigger) => Promise<DispatchResult>;
  log: SchedulerLogger;
}

export interface SkillScheduler<DispatchResult = unknown> {
  /** Re-read the sources and replace the registrations. Serialised: overlapping
   *  calls queue. A failed read keeps the current registrations. */
  refresh: () => Promise<number>;
  /** Unregister every skill task, after whatever refresh is running. */
  clear: () => Promise<void>;
  list: () => ScheduledSkillTask[];
  /** Run a registered skill now, without a claim (a person asked for it). Null when unknown. */
  runNow: (taskId: string) => Promise<DispatchResult | null>;
}

// A claim prunes its task's old claims at most this often.
const PRUNE_EVERY_MS = ONE_DAY_MS;

interface SchedulerState {
  registered: Map<string, ScheduledSkillTask>;
  /** Ticks between "this task is registered" and "its dispatch has started". */
  claiming: Set<Promise<unknown>>;
  lastPruneMs: Map<string, number>;
}

type RunById = (taskId: string, picked: TaskSchedule, ctx: TaskRunContext) => Promise<void>;

export function createSkillScheduler<DispatchResult>(deps: SkillSchedulerDeps<DispatchResult>): SkillScheduler<DispatchResult> {
  const state: SchedulerState = { registered: new Map(), claiming: new Set(), lastPruneMs: new Map() };
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const run: RunById = (taskId, picked, ctx) => runLive(deps, state, taskId, picked, ctx);

  return {
    refresh: () => enqueue(() => replaceRegistrations(deps, state, run)),
    clear: () => enqueue(() => swapRegistrations(deps, state, [], run)),
    list: () => [...state.registered.values()],
    runNow: async (taskId) => {
      const task = state.registered.get(taskId);
      return task ? deps.dispatch(task, TASK_TRIGGERS.manual) : null;
    },
  };
}

async function replaceRegistrations<DispatchResult>(deps: SkillSchedulerDeps<DispatchResult>, state: SchedulerState, run: RunById): Promise<number> {
  const { tasks, skipped } = planSkillTasks(await deps.listSources(), deps.canRunAgent);
  skipped.forEach((skip) => deps.log.warn("skill schedule not registered", { ...skip }));
  const previousCount = state.registered.size;
  await swapRegistrations(deps, state, tasks, run);
  if (previousCount > 0 || state.registered.size > 0) deps.log.info("skill schedules refreshed", { previous: previousCount, current: state.registered.size });
  return state.registered.size;
}

// Waits out every claim in progress, then swaps with no await in between, so a
// tick never claims a window for a task that is being replaced.
async function swapRegistrations<DispatchResult>(
  deps: SkillSchedulerDeps<DispatchResult>,
  state: SchedulerState,
  tasks: readonly ScheduledSkillTask[],
  run: RunById,
): Promise<void> {
  while (state.claiming.size > 0) await Promise.allSettled([...state.claiming]);
  state.registered.forEach((_task, taskId) => deps.taskManager.removeTask(taskId));
  state.registered = new Map();
  tasks.forEach((task) => registerOne(deps, state, task, run));
}

// The task manager throws on an id it already holds (a host task named `skill.*`):
// that one skill is left out, not the rest.
function registerOne<DispatchResult>(deps: SkillSchedulerDeps<DispatchResult>, state: SchedulerState, task: ScheduledSkillTask, run: RunById): void {
  try {
    deps.taskManager.registerTask({ id: task.id, description: task.description, schedule: task.schedule, run: (ctx) => run(task.id, task.schedule, ctx) });
    state.registered.set(task.id, task);
  } catch (err) {
    deps.log.warn("skill schedule not registered", { taskId: task.id, reason: "id-in-use", detail: String(err) });
  }
}

// Looks the task up when the tick runs, not when it was registered: a tick that
// picked a definition before a refresh must not run the skill as it was then.
// The tick decided "due" for the schedule it picked, so a changed schedule waits
// for its own window rather than running now.
async function runLive<DispatchResult>(
  deps: SkillSchedulerDeps<DispatchResult>,
  state: SchedulerState,
  taskId: string,
  picked: TaskSchedule,
  ctx: TaskRunContext,
): Promise<void> {
  const task = state.registered.get(taskId);
  if (!task || !isSameSchedule(task.schedule, picked)) return;
  const started = claimAndStart(deps, state, task, ctx);
  state.claiming.add(started);
  const dispatched = await started.finally(() => state.claiming.delete(started));
  if (dispatched) await Promise.all([dispatched.done, dispatched.pruned]);
}

function isSameSchedule(left: TaskSchedule, right: TaskSchedule): boolean {
  if (left.type === SCHEDULE_TYPES.daily) return right.type === SCHEDULE_TYPES.daily && left.time === right.time;
  return right.type === SCHEDULE_TYPES.interval && left.intervalMs === right.intervalMs;
}

async function claimAndStart<DispatchResult>(
  deps: SkillSchedulerDeps<DispatchResult>,
  state: SchedulerState,
  task: ScheduledSkillTask,
  ctx: TaskRunContext,
): Promise<{ done: Promise<DispatchResult>; pruned: Promise<void> } | null> {
  const windowMs = latestWindowAtOrBefore(task.schedule, ctx.now.getTime());
  if (windowMs === null) return null;
  if (!(await claimScheduledWindow(task.claimRoot, task.id, windowMs))) {
    deps.log.info("skill window already claimed, not running", { taskId: task.id, windowMs });
    return null;
  }
  const done = deps.dispatch(task, TASK_TRIGGERS.scheduled);
  // Awaited by runLive a few microtasks on; marked handled so a fast failure is not reported unhandled first.
  done.catch(() => undefined);
  return { done, pruned: pruneOccasionally(deps, state, task, windowMs) };
}

async function pruneOccasionally<DispatchResult>(
  deps: SkillSchedulerDeps<DispatchResult>,
  state: SchedulerState,
  task: ScheduledSkillTask,
  windowMs: number,
): Promise<void> {
  const lastMs = state.lastPruneMs.get(task.id);
  if (lastMs !== undefined && windowMs - lastMs < PRUNE_EVERY_MS) return;
  state.lastPruneMs.set(task.id, windowMs);
  await pruneClaims(task.claimRoot, task.id, windowMs).catch((err: unknown) =>
    deps.log.warn("skill claim prune failed", { taskId: task.id, error: String(err) }),
  );
}
