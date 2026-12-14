// User-created scheduled tasks (#357 Phase 3).
//
// Users can create tasks via the API or MCP tool. Each task fires
// `startChat()` with its prompt when the schedule triggers.
//
// Tasks are persisted in `config/scheduler/tasks.json` and
// registered with the task-manager at startup. CRUD operations
// trigger a refresh that unregisters old tasks and registers new ones.

import { loadUserTasks as loadRaw, saveUserTasks } from "../../utils/files/user-tasks-io.js";
import type { MissedRunPolicy } from "@receptron/task-scheduler";
import { SCHEDULE_TYPES, MISSED_RUN_POLICIES } from "@receptron/task-scheduler";
import type { TaskSchedule as LocalTaskSchedule, ITaskManager } from "../../events/task-manager/index.js";
import { DEFAULT_ROLE_ID } from "../../../src/config/roles.js";
import { SESSION_ORIGINS, type SessionOrigin } from "../../../src/types/session.js";
import { log } from "../../system/logger/index.js";
import { isRecord } from "../../utils/types.js";
import { makeUuid } from "../../utils/id.js";
import { TASK_TRIGGERS, type TaskTrigger } from "../../events/scheduler-adapter.js";
import { fireScheduledChat } from "./scheduled-run.js";
import { createWindowClaimer, isSameSchedule } from "@mulmoclaude/core/scheduler";

// ── Types ───────────────────────────────────────────────────────

export interface PersistedUserTask {
  id: string;
  name: string;
  description: string;
  schedule: LocalTaskSchedule;
  missedRunPolicy: MissedRunPolicy;
  enabled: boolean;
  roleId: string;
  prompt: string;
  createdAt: string;
  updatedAt: string;
}

export function loadUserTasks(workspaceRoot?: string): PersistedUserTask[] {
  return loadRaw<PersistedUserTask>(workspaceRoot);
}

// ── Validation ──────────────────────────────────────────────────

function isValidDailyTime(value: string): boolean {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);
}

function isValidSchedule(scheduleValue: unknown): scheduleValue is LocalTaskSchedule {
  if (!isRecord(scheduleValue)) return false;
  if (scheduleValue.type === SCHEDULE_TYPES.interval) {
    return typeof scheduleValue.intervalMs === "number" && scheduleValue.intervalMs > 0;
  }
  if (scheduleValue.type === SCHEDULE_TYPES.daily) {
    return typeof scheduleValue.time === "string" && isValidDailyTime(scheduleValue.time);
  }
  return false;
}

function isValidMissedRunPolicy(policy: unknown): policy is MissedRunPolicy {
  return policy === MISSED_RUN_POLICIES.skip || policy === MISSED_RUN_POLICIES.runOnce || policy === MISSED_RUN_POLICIES.runAll;
}

export type ValidateResult = { kind: "ok"; task: PersistedUserTask } | { kind: "error"; error: string };

export function validateAndCreate(input: unknown): ValidateResult {
  if (!isRecord(input)) {
    return { kind: "error", error: "request body required" };
  }
  if (typeof input.name !== "string" || input.name.trim().length === 0) {
    return { kind: "error", error: "name required" };
  }
  if (typeof input.prompt !== "string" || input.prompt.trim().length === 0) {
    return { kind: "error", error: "prompt required" };
  }
  if (!isValidSchedule(input.schedule)) {
    return { kind: "error", error: "valid schedule required" };
  }
  const missedRunPolicy = isValidMissedRunPolicy(input.missedRunPolicy) ? input.missedRunPolicy : MISSED_RUN_POLICIES.runOnce;
  const roleId = typeof input.roleId === "string" ? input.roleId : DEFAULT_ROLE_ID;

  const now = new Date().toISOString();
  const task: PersistedUserTask = {
    id: makeUuid(),
    name: input.name.trim(),
    description: typeof input.description === "string" ? input.description.trim() : "",
    schedule: input.schedule,
    missedRunPolicy,
    enabled: true,
    roleId,
    prompt: input.prompt.trim(),
    createdAt: now,
    updatedAt: now,
  };
  return { kind: "ok", task };
}

export type UpdateResult = { kind: "ok"; tasks: PersistedUserTask[] } | { kind: "error"; error: string };

export function applyUpdate(tasks: PersistedUserTask[], taskId: string, patch: unknown): UpdateResult {
  if (!isRecord(patch)) {
    return { kind: "error", error: "request body required" };
  }
  const index = tasks.findIndex((task) => task.id === taskId);
  const existing = tasks[index];
  if (existing === undefined) {
    return { kind: "error", error: `task not found: ${taskId}` };
  }
  const updated: PersistedUserTask = { ...existing };
  // patch is validated as non-null object above; spread into Record
  const patchRecord: Record<string, unknown> = { ...patch };

  if (typeof patchRecord.name === "string" && patchRecord.name.trim().length > 0) {
    updated.name = patchRecord.name.trim();
  }
  if (typeof patchRecord.description === "string") {
    updated.description = patchRecord.description.trim();
  }
  if (isValidSchedule(patchRecord.schedule)) {
    updated.schedule = patchRecord.schedule;
  }
  if (isValidMissedRunPolicy(patchRecord.missedRunPolicy)) {
    updated.missedRunPolicy = patchRecord.missedRunPolicy;
  }
  if (typeof patchRecord.enabled === "boolean") {
    updated.enabled = patchRecord.enabled;
  }
  if (typeof patchRecord.roleId === "string") {
    updated.roleId = patchRecord.roleId;
  }
  if (typeof patchRecord.prompt === "string" && patchRecord.prompt.trim().length > 0) {
    updated.prompt = patchRecord.prompt.trim();
  }
  updated.updatedAt = new Date().toISOString();

  const next = [...tasks];
  next[index] = updated;
  return { kind: "ok", tasks: next };
}

// ── Mutexed CRUD ────────────────────────────────────────────────
// Serialize read-modify-write sequences so concurrent API calls
// don't clobber each other's changes.

let crudMutex: Promise<void> = Promise.resolve();

export async function withUserTaskLock<T>(
  lockFn: (tasks: PersistedUserTask[]) => Promise<{
    tasks: PersistedUserTask[];
    result: T;
  }>,
): Promise<T> {
  const prev = crudMutex;
  let release: () => void = () => {};
  crudMutex = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    await prev;
    const current = loadUserTasks();
    const { tasks: next, result } = await lockFn(current);
    await saveUserTasks(next);
    await refreshUserTasks();
    return result;
  } finally {
    release();
  }
}

// ── Task registration ───────────────────────────────────────────

const USER_TASK_PREFIX = "user.";
// The enabled tasks as last registered, by task-manager id: a tick looks its task up here
// when it runs, since the definition it picked may predate a refresh.
interface LiveUserTask {
  task: PersistedUserTask;
  /** The registration it came from: a tick picked under an earlier one is not run under this. */
  deps: UserTaskDeps;
}
let liveUserTasks = new Map<string, LiveUserTask>();
// Ticks between "picked this task" and "its chat has started".
const claiming = new Set<Promise<unknown>>();
let cachedUserTaskDeps: UserTaskDeps | null = null;
let userTaskMutex: Promise<number> = Promise.resolve(0);
// MulmoTerminal registers the same `tasks.json` under the same ids on a shared workspace.
const windowClaims = createWindowClaimer({
  info: (message, data) => log.info("user-tasks", message, data),
  warn: (message, data) => log.warn("user-tasks", message, data),
  error: (message, data) => log.error("user-tasks", message, data),
});

export interface UserTaskDeps {
  taskManager: ITaskManager;
  /** Where each run's window claim is made: the workspace, which every host reading this
   *  `tasks.json` shares, so one window runs once between them. */
  workspaceRoot: string;
  startChat: (params: { message: string; roleId: string; chatSessionId: string; origin?: SessionOrigin }) => Promise<{ kind: string; error?: string }>;
}

// A copy per call: the registration's identity, and the manager its tasks are removed from,
// must not change when the caller reuses or edits the object it passed.
export async function registerUserTasks(deps: UserTaskDeps): Promise<number> {
  const registration: UserTaskDeps = { taskManager: deps.taskManager, workspaceRoot: deps.workspaceRoot, startChat: deps.startChat };
  cachedUserTaskDeps = registration;
  return serializedRefreshUserTasks(registration);
}

export async function refreshUserTasks(): Promise<number> {
  if (!cachedUserTaskDeps) {
    log.warn("user-tasks", "refreshUserTasks called before initial register");
    return 0;
  }
  return serializedRefreshUserTasks(cachedUserTaskDeps);
}

function serializedRefreshUserTasks(deps: UserTaskDeps): Promise<number> {
  userTaskMutex = userTaskMutex.then(
    () => doRegisterUserTasks(deps),
    () => doRegisterUserTasks(deps),
  );
  return userTaskMutex;
}

// Waits out every claim in progress, then swaps with no await in between, so a tick
// never claims a window for a task that is being removed or changed.
async function doRegisterUserTasks(deps: UserTaskDeps): Promise<number> {
  const { taskManager } = deps;
  while (claiming.size > 0) await Promise.allSettled([...claiming]);
  const tasks = loadUserTasks(deps.workspaceRoot);

  liveUserTasks.forEach((live, taskId) => live.deps.taskManager.removeTask(taskId));
  const previousCount = liveUserTasks.size;
  liveUserTasks = new Map<string, LiveUserTask>();
  let registered = 0;

  for (const task of tasks) {
    if (!task.enabled) continue;

    const taskId = `${USER_TASK_PREFIX}${task.id}`;
    const picked = task.schedule;
    taskManager.registerTask({
      id: taskId,
      description: `User task: ${task.name}`,
      schedule: picked,
      run: (ctx) => runLiveUserTask(deps, taskId, picked, ctx.now),
    });

    liveUserTasks.set(taskId, { task, deps });
    registered++;
  }

  if (previousCount > 0 || registered > 0) {
    log.info("user-tasks", "user tasks refreshed", {
      previous: previousCount,
      current: registered,
    });
  }

  return registered;
}

// The task as it is now, run only when the tick picked its current schedule: a changed
// schedule waits for its own window, and a removed task does not run.
// A refresh stops waiting for this run once its chat has STARTED, not when it ends: a chat that
// waits on a refresh would otherwise wait on itself. So the chat comes back wrapped, not adopted.
// The window's claim marker stays on disk until it is pruned.
async function runLiveUserTask(deps: UserTaskDeps, taskId: string, picked: LocalTaskSchedule, now: Date): Promise<void> {
  const started = claimAndFire(deps, taskId, picked, now);
  claiming.add(started);
  const dispatched = await started.finally(() => claiming.delete(started));
  if (dispatched) await dispatched.fired;
}

async function claimAndFire(deps: UserTaskDeps, taskId: string, picked: LocalTaskSchedule, now: Date): Promise<{ fired: Promise<string> } | null> {
  const live = liveUserTasks.get(taskId);
  if (!live || live.deps !== deps || !isSameSchedule(live.task.schedule, picked)) return null;
  if (!(await windowClaims.claim(deps.workspaceRoot, taskId, live.task.schedule, now))) return null;
  const fired = fireUserTask(live.task, TASK_TRIGGERS.scheduled, deps.startChat);
  // Awaited by runLiveUserTask a few microtasks on; marked handled so a fast failure is not reported unhandled first.
  fired.catch(() => undefined);
  return { fired };
}

// Fire one user task: dispatch its prompt as a chat and record the run (history
// + last/next-run state) so the Automations page reflects it.
async function fireUserTask(task: PersistedUserTask, trigger: TaskTrigger, startChat = cachedUserTaskDeps?.startChat): Promise<string> {
  if (!startChat) throw new Error("user task scheduler not initialized");
  return fireScheduledChat({
    id: userTaskManagerId(task.id),
    name: task.name,
    schedule: task.schedule,
    message: task.prompt,
    roleId: task.roleId,
    origin: SESSION_ORIGINS.scheduler,
    trigger,
    logScope: "user-tasks",
    failureLabel: "user task",
    startChat,
  });
}

/** The task-manager id a user task registers under — used by the API to read
 *  its execution state (which is keyed by the prefixed id). */
export function userTaskManagerId(taskId: string): string {
  return `${USER_TASK_PREFIX}${taskId}`;
}

/** Manually fire a user task by its (unprefixed) id. Returns the spawned chat
 *  session id, or null if no such task exists. */
export async function runUserTaskNow(taskId: string): Promise<string | null> {
  const task = loadUserTasks().find((userTask) => userTask.id === taskId);
  if (!task) return null;
  return fireUserTask(task, TASK_TRIGGERS.manual);
}
