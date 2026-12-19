// Adapter that wires the pure scheduler library (@receptron/task-scheduler)
// to a host's task-manager + workspace. Registers system tasks, runs
// catch-up on startup, and persists execution state + logs.
//
// Host-agnostic: the workspace root, the atomic file writer, and the
// logger are injected via `configureScheduler`. The host supplies its OWN
// system tasks (journal / feeds / user-cron in MulmoClaude) to
// `initScheduler` — the package owns no task definitions. Deliberately
// thin: all complex scheduling logic lives in @receptron/task-scheduler.

import { existsSync } from "node:fs";
import { readFile, mkdir, lstat } from "node:fs/promises";
import path from "node:path";
import {
  type TaskExecutionState,
  type TaskLogEntry,
  type CatchUpTask,
  type TaskTrigger,
  emptyState,
  computeCatchUpPlan,
  nextWindowAfter,
  loadState,
  saveState,
  appendLogEntry,
  queryLog,
  TASK_RESULTS,
  TASK_TRIGGERS,
  type MISSED_RUN_POLICIES,
  type StateMap,
  type StateDeps,
  type LogDeps,
} from "@receptron/task-scheduler";
import type { ITaskManager, TaskDefinition, SchedulerLogger } from "./task-manager.js";
import { latestWindowAtOrBefore, toLibrarySchedule, unfireableScheduleReason, windowToIso } from "./schedule-window.js";
import { errorMessage } from "../utils/errors.js";
import { workspaceFolderPath } from "../files/workspaceBoundary.js";
import { appendFileAtPath } from "../files/workspaceWrite.js";
import { fileLockPath, liveLockClock, withFileLock } from "../utils/fileLock.js";
import { isErrorWithCode } from "@mulmoclaude/common";
import { mergeStateMaps, runStatePatch, skipStatePatch, type StatePatchFor } from "./state-merge.js";
import { isCoveredByStartup } from "./startup-coverage.js";
import { assertPlainDirectories } from "./plain-directories.js";

export const SCHEDULER_CONFIG_DIR = "config/scheduler";
const SCHEDULER_DATA_DIR = "data/scheduler/logs";

// ── Host injection ────────────────────────────────────────────────

export interface SchedulerConfig {
  /** Absolute workspace root — state.json + logs hang off it. */
  workspaceRoot: string;
  /** Host atomic file writer (used with `uniqueTmp` for the state file). */
  writeFileAtomic: (filePath: string, content: string, opts: { uniqueTmp: boolean }) => Promise<void>;
  /** Optional logger. */
  log?: SchedulerLogger;
}

const NOOP_LOG: SchedulerLogger = { info: () => {}, warn: () => {}, error: () => {} };

let config: SchedulerConfig | null = null;

/** Wire the adapter to a host. Call once at startup, before `initScheduler`. */
export function configureScheduler(injected: SchedulerConfig): void {
  config = injected;
}

function requireConfig(): SchedulerConfig {
  if (!config) throw new Error("scheduler: configureScheduler() not called");
  return config;
}

function logger(): SchedulerLogger {
  return config?.log ?? NOOP_LOG;
}

// ── Paths ─────────────────────────────────────────────────────────

function stateFilePath(): string {
  return path.join(requireConfig().workspaceRoot, SCHEDULER_CONFIG_DIR, "state.json");
}

function logsDir(): string {
  return path.join(requireConfig().workspaceRoot, SCHEDULER_DATA_DIR);
}

// ── I/O deps (real filesystem) ────────────────────────────────────

/** A lenient decode turns each invalid byte into U+FFFD, so two corrupt task ids become one key
 *  and JSON.parse keeps only the last: history lost by a read that "succeeded". A BOM is kept, as
 *  `readFile(path, "utf-8")` keeps it, so such a file is refused as before. */
const STRICT_UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function stateDeps(): StateDeps {
  return {
    readFile: async (filePath: string) => STRICT_UTF8.decode(await readFile(filePath)),
    writeFileAtomic: (filePath: string, content: string) => requireConfig().writeFileAtomic(filePath, content, { uniqueTmp: true }),
  };
}

/** `loadState` follows a link and opens whatever is there, so a FIFO would block it and a link —
 *  dangling ones read as missing — would be replaced by the next save. Only a regular file or
 *  nothing at all is read; the check runs before every load. */
async function loadStateFile(statePath: string): Promise<StateMap> {
  const leaf = await lstat(statePath).catch((err: unknown) => {
    if (isErrorWithCode(err) && err.code === "ENOENT") return null;
    throw new Error(`cannot read scheduler state ${statePath}: ${String(err)}`, { cause: err });
  });
  if (leaf !== null && !leaf.isFile()) throw new Error(`scheduler state ${statePath} is not a regular file`);
  return loadState(statePath, stateDeps());
}

const logDeps: LogDeps = {
  appendFile: (filePath: string, content: string) => appendFileAtPath(filePath, content),
  readFile: (filePath: string) => readFile(filePath, "utf-8"),
  exists: existsSync,
  ensureDir: (directoryPath: string) => mkdir(workspaceFolderPath(directoryPath), { recursive: true }).then(() => {}),
};

// ── System task registry ──────────────────────────────────────────

export interface SystemTaskDef {
  id: string;
  name: string;
  description: string;
  schedule: TaskDefinition["schedule"];
  missedRunPolicy: typeof MISSED_RUN_POLICIES.skip | typeof MISSED_RUN_POLICIES.runOnce | typeof MISSED_RUN_POLICIES.runAll;
  run: () => Promise<void>;
}

// ── Public API ────────────────────────────────────────────────────

let stateMap: StateMap = new Map();
/** Updates from this process run one at a time, in the order they were asked for. */
let stateQueue: Promise<void> = Promise.resolve();
const systemTasks: SystemTaskDef[] = [];
let taskManagerRef: ITaskManager | null = null;

/**
 * Initialize the scheduler adapter. Call once at server startup AFTER the
 * task-manager is created but BEFORE `taskManager.start()`.
 */
export async function initScheduler(taskManager: ITaskManager, tasks: SystemTaskDef[]): Promise<void> {
  // Before any I/O: the ticker may already be running, and a boundary crossed during the load must
  // fall after the starting point, where the catch-up plan sees it.
  const bootedAt = new Date().toISOString();
  // No logs mkdir here: appending a log entry creates the directory, and a broken logs path must
  // cost only the run logs, not the state load and every system task.
  await mkdir(workspaceFolderPath(path.dirname(stateFilePath())), { recursive: true });
  // Queued behind any update still being saved: a host re-runs init to reload, and a load that
  // overtook a save would plan catch-up without that run and run its window again.
  await enqueueStateWork(async () => {
    stateMap = await loadStateFile(stateFilePath());
  });
  systemTasks.length = 0;
  systemTasks.push(...tasks);
  taskManagerRef = taskManager;
  await seedStartingPoints(tasks, bootedAt);

  const plan = computeCatchUpPlan(catchUpTasksFor(tasks), stateMap, Date.now());
  // The windows start-up dealt with, kept here as well as saved: a save can fail, and the first tick
  // must not take a window this process already ran or chose to skip for one still owed.
  const handledAtStartup = new Map<string, string>();

  for (const skip of plan.skipped) {
    logger().info("catch-up skipped", { taskId: skip.taskId, windows: skip.windowCount });
    handledAtStartup.set(skip.taskId, skip.lastWindow);
    const schedule = tasks.find((taskDef) => taskDef.id === skip.taskId)?.schedule;
    // A skip that moves the cursor also moves the next time past it, or the UI shows one already gone.
    await safeUpdateState(skip.taskId, (current) => {
      const patch = skipStatePatch(current, skip.lastWindow);
      const advances = current.lastRunAt === null || Date.parse(skip.lastWindow) > Date.parse(current.lastRunAt);
      return advances && schedule ? { ...patch, nextScheduledAt: computeNextScheduledFor(schedule) } : patch;
    });
  }

  if (plan.runs.length > 0) {
    logger().info("catch-up enqueued", { runs: plan.runs.length });
    for (const run of plan.runs) {
      const task = tasks.find((taskDef) => taskDef.id === run.taskId);
      if (!task) continue;
      handledAtStartup.set(task.id, run.context.scheduledFor);
      await executeAndLog(task, run.context.scheduledFor, TASK_TRIGGERS.catchUp);
    }
  }

  for (const task of tasks) {
    taskManager.registerTask({
      id: task.id,
      description: task.description,
      schedule: task.schedule,
      run: (ctx) => runScheduled(task, ctx.now.getTime(), bootedAt, handledAtStartup.get(task.id) ?? null),
    });
  }

  logger().info("initialized", { tasks: tasks.map((taskDef) => taskDef.id), stateEntries: stateMap.size });
}

/** The first tick looks back over the interval before it, and the ticker may start before init, so
 *  it can be handed a window start-up already covered (`isCoveredByStartup`). That is not run. */
async function runScheduled(task: SystemTaskDef, tickMs: number, bootedAt: string, handledAtStartup: string | null): Promise<void> {
  const windowIso = computeCurrentWindow(task, tickMs);
  if (isCoveredByStartup(windowIso, bootedAt, handledAtStartup)) return;
  await executeAndLog(task, windowIso, TASK_TRIGGERS.scheduled);
}

/** A task with no `lastRunAt` reads to the catch-up plan as just registered, so it is owed nothing —
 *  and since nothing is then written, every boot reads it that way and a window the host is never up
 *  for never runs once. Seeding the boot time starts the accounting, so the boot after a missed window
 *  catches it up. The time, not its window: a window reaches back before the task existed, which a
 *  shortened schedule would owe; and a window that began before the boot is not run (`runScheduled`). One
 *  time for every task, taken before init's first read, so no boundary falls between two tasks or
 *  before a load that crosses one. Through the locked merge,
 *  decided on the entry re-read there, so another host's run is kept. No run is claimed. */
async function seedStartingPoints(tasks: SystemTaskDef[], bootedAt: string): Promise<void> {
  const unseeded = tasks.filter((task) => unfireableScheduleReason(task.schedule) === null && (stateMap.get(task.id)?.lastRunAt ?? null) === null);
  for (const task of unseeded) {
    await safeUpdateState(task.id, (current) =>
      current.lastRunAt === null ? { lastRunAt: bootedAt, nextScheduledAt: computeNextScheduledFor(task.schedule) } : {},
    );
  }
  // Read back after the writes: a task another host started at the same instant is listed too.
  const startedHere = unseeded.filter((task) => stateMap.get(task.id)?.lastRunAt === bootedAt).map((task) => task.id);
  if (startedHere.length > 0) logger().info("first-run starting point set", { tasks: startedHere.join(", ") });
}

/** The catch-up input, with the tasks that can never fire left out. Their
 *  windows come back NaN rather than null, which `listMissedWindows` cannot
 *  see the end of — it fills to its cap and the first `new Date(NaN)` throws
 *  `RangeError`, taking every other task's catch-up down with it at startup.
 *  Registration still happens, so the task-manager reports the bad schedule. */
function catchUpTasksFor(tasks: SystemTaskDef[]): CatchUpTask[] {
  return tasks
    .filter((taskDef) => {
      const reason = unfireableScheduleReason(taskDef.schedule);
      if (reason === null) return true;
      logger().error(`schedule has an unusable ${reason.field} — skipping catch-up, this task will never run`, {
        taskId: taskDef.id,
        [reason.field]: reason.value,
      });
      return false;
    })
    .map((taskDef) => ({
      id: taskDef.id,
      name: taskDef.name,
      schedule: toLibrarySchedule(taskDef.schedule),
      missedRunPolicy: taskDef.missedRunPolicy,
      enabled: true,
    }));
}

/** Apply a schedule override to a running system task. Updates the
 *  in-memory task definition, the task-manager, and recalculates
 *  nextScheduledAt in persisted state. */
export async function applyScheduleOverride(taskId: string, schedule: SystemTaskDef["schedule"]): Promise<boolean> {
  const task = systemTasks.find((taskDef) => taskDef.id === taskId);
  if (!task || !taskManagerRef) return false;
  if (!taskManagerRef.updateSchedule(taskId, schedule)) return false;
  task.schedule = schedule;

  // Recalculated when the update runs, under the lock, so the UI reflects the schedule then in force.
  await safeUpdateState(taskId, () => ({ nextScheduledAt: computeNextScheduledFor(task.schedule) }));

  return true;
}

/** Query execution logs — used by API routes. */
export async function getSchedulerLogs(opts: { since?: string | undefined; taskId?: string | undefined; limit?: number | undefined }): Promise<TaskLogEntry[]> {
  return queryLog(logsDir(), opts, logDeps);
}

/** Get all task states — used by API routes. */
export function getSchedulerTasks(): {
  id: string;
  name: string;
  description: string;
  schedule: TaskDefinition["schedule"];
  missedRunPolicy: string;
  state: TaskExecutionState;
}[] {
  return systemTasks.map((taskDef) => ({
    id: taskDef.id,
    name: taskDef.name,
    description: taskDef.description,
    schedule: taskDef.schedule,
    missedRunPolicy: taskDef.missedRunPolicy,
    state: stateMap.get(taskDef.id) ?? emptyState(taskDef.id),
  }));
}

/** Read the persisted execution state for any task id (system, user, or
 *  skill). Returns an empty state when the id has never run — used by the API
 *  route to attach last-run / next-run / history state to user + skill tasks
 *  it lists from other sources. */
export function getSchedulerTaskState(taskId: string): TaskExecutionState {
  return stateMap.get(taskId) ?? emptyState(taskId);
}

/** Record a run of an EXTERNAL (skill / user) task — one registered directly
 *  on the task-manager rather than through `initScheduler`. Persists a log
 *  entry + updates state so these tasks get the same history / last-run /
 *  next-run as system tasks. Because they are fire-and-forget (`startChat`
 *  spawns an async chat), `errorMessage` reflects whether the *dispatch*
 *  succeeded, not the chat's eventual outcome; `chatSessionId` links the run
 *  to the spawned session. */
export async function recordExternalRun(params: {
  id: string;
  name: string;
  schedule: TaskDefinition["schedule"];
  scheduledFor: string;
  startedAt: string;
  durationMs: number;
  trigger: TaskTrigger;
  errorMessage: string | null;
  chatSessionId?: string | undefined;
}): Promise<void> {
  await persistRun({
    meta: { id: params.id, name: params.name, schedule: params.schedule },
    scheduledFor: params.scheduledFor,
    startedAt: params.startedAt,
    durationMs: params.durationMs,
    trigger: params.trigger,
    errMsg: params.errorMessage,
    chatSessionId: params.chatSessionId,
  });
}

/** Test-only: clear config + in-memory state. */
export function resetSchedulerForTesting(): void {
  config = null;
  stateMap = new Map();
  stateQueue = Promise.resolve();
  systemTasks.length = 0;
  taskManagerRef = null;
}

// ── Internal ──────────────────────────────────────────────────────

async function executeAndLog(task: SystemTaskDef, scheduledFor: string, trigger: TaskTrigger): Promise<void> {
  const startedAt = new Date().toISOString();
  const startMs = Date.now();
  let errMsg: string | null = null;
  try {
    await task.run();
  } catch (err) {
    errMsg = errorMessage(err);
    logger().error("task failed", { taskId: task.id, error: errMsg });
  }
  const durationMs = Date.now() - startMs;
  // Persistence is best-effort — never let disk failures propagate to the
  // tick loop or abort startup catch-up.
  await persistRun({ meta: { id: task.id, name: task.name, schedule: task.schedule }, scheduledFor, startedAt, durationMs, trigger, errMsg });
}

/** The minimum a run needs to persist state + a log entry — shared by system
 *  tasks (`executeAndLog`) and external skill/user runs (`recordExternalRun`). */
interface TaskRunMeta {
  id: string;
  name: string;
  schedule: TaskDefinition["schedule"];
}

interface RunRecord {
  meta: TaskRunMeta;
  scheduledFor: string;
  startedAt: string;
  durationMs: number;
  trigger: TaskTrigger;
  errMsg: string | null;
  chatSessionId?: string | undefined;
}

/** Best-effort persistence — state and log are independent, so one failing
 *  never blocks the other and neither propagates upward. */
async function persistRun(run: RunRecord): Promise<void> {
  // Taken before the state write, which can wait on the lock: that wait is not part of the run.
  const completedAt = new Date().toISOString();
  await writeRunState(run);
  await writeRunLog(run, completedAt);
}

async function writeRunState(run: RunRecord): Promise<void> {
  const { meta, scheduledFor, durationMs, errMsg } = run;
  const outcome = { scheduledFor, durationMs, errorMessage: errMsg, success: TASK_RESULTS.success, error: TASK_RESULTS.error };
  try {
    // The next time is computed when the update runs, after any wait for the lock, so it is not already past.
    await mergeTaskState(meta.id, (current) => runStatePatch(current, { ...outcome, nextScheduledAt: computeNextScheduledFor(meta.schedule) }));
  } catch (err) {
    logger().warn("state persistence failed", { taskId: meta.id, error: String(err) });
  }
}

async function writeRunLog(run: RunRecord, completedAt: string): Promise<void> {
  const { meta, scheduledFor, startedAt, durationMs, trigger, errMsg, chatSessionId } = run;
  const isSuccess = errMsg === null;
  try {
    await appendLogEntry(
      logsDir(),
      {
        taskId: meta.id,
        taskName: meta.name,
        scheduledFor,
        startedAt,
        completedAt,
        result: isSuccess ? TASK_RESULTS.success : TASK_RESULTS.error,
        durationMs,
        trigger,
        ...(errMsg !== null && { errorMessage: errMsg }),
        ...(chatSessionId !== undefined && { chatSessionId }),
      },
      logDeps,
    );
  } catch (err) {
    logger().warn("log persistence failed", { taskId: meta.id, error: String(err) });
  }
}

type PatchFor = StatePatchFor;

/** Update one task's entry without dropping anyone else's (#3835). Another host on this
 *  workspace saves the same file, so under the lock the file is read again and merged
 *  (`mergeStateMaps`), the update is computed from the entry just read, and the result is
 *  both written and kept. Queued, so two updates from this process never interleave. */
function mergeTaskState(taskId: string, patchFor: PatchFor): Promise<void> {
  return enqueueStateWork(() => lockedMerge(taskId, patchFor));
}

/** Loads and updates of the state map run one at a time, in the order they were asked for. */
function enqueueStateWork(work: () => Promise<void>): Promise<void> {
  const result = stateQueue.then(work);
  stateQueue = result.catch(() => undefined);
  return result;
}

async function lockedMerge(taskId: string, patchFor: PatchFor): Promise<void> {
  const statePath = stateFilePath();
  const mutate = () => mergeAndSave(statePath, taskId, patchFor);
  if (!(await lockPathIsPlain(statePath))) {
    logger().warn("scheduler state directory or lock is linked or not a regular file — updating without the lock", { statePath });
    return mutate();
  }
  return withFileLock(fileLockPath(statePath), mutate, {
    label: "scheduler state",
    warn: (message, data) => logger().warn(message, data),
    clock: liveLockClock,
  });
}

/** The lock reads, ages and may unlink its file, so it is only used where every directory down
 *  to it is a plain one and the lock, if present, is a regular file — never through a link. */
async function lockPathIsPlain(statePath: string): Promise<boolean> {
  const root = requireConfig().workspaceRoot;
  const segments = SCHEDULER_CONFIG_DIR.split("/");
  const dirs = segments.map((_segment, index) => path.join(root, ...segments.slice(0, index + 1)));
  try {
    await assertPlainDirectories(dirs);
  } catch {
    return false;
  }
  // Only "not there" counts as absent: any other failure leaves the leaf unknown, so no lock.
  const lockStats = await lstat(fileLockPath(statePath)).catch((err: unknown) => (isErrorWithCode(err) && err.code === "ENOENT" ? null : undefined));
  return lockStats === null || lockStats?.isFile() === true;
}

async function mergeAndSave(statePath: string, taskId: string, patchFor: PatchFor): Promise<void> {
  stateMap = mergeStateMaps(stateMap, await loadStateFile(statePath));
  const current = stateMap.get(taskId) ?? emptyState(taskId);
  const updated: StateMap = new Map(stateMap).set(taskId, { ...current, ...patchFor(current) });
  // Kept only once saved: an update the file never got is dropped (the caller logs it), not replayed.
  await saveState(statePath, updated, stateDeps());
  stateMap = updated;
}

/** Safe state update — swallows errors. */
async function safeUpdateState(taskId: string, patchFor: PatchFor): Promise<void> {
  try {
    await mergeTaskState(taskId, patchFor);
  } catch (err) {
    logger().warn("state update failed", { taskId, error: String(err) });
  }
}

/** Compute the window boundary that the current tick belongs to. For
 *  scheduled runs, this is the epoch-aligned window — not the wall-clock
 *  time of execution. This keeps lastRunAt consistent with catch-up's
 *  window-based accounting. `tickMs` is the tick's own clock, not
 *  `Date.now()`: the two drift apart by however long the tick took to reach
 *  this task, and under an injected clock they are unrelated. */
function computeCurrentWindow(task: SystemTaskDef, tickMs: number): string {
  return windowToIso(latestWindowAtOrBefore(task.schedule, tickMs)) ?? new Date(tickMs).toISOString();
}

function computeNextScheduledFor(schedule: TaskDefinition["schedule"]): string | null {
  // The engine will never fire this one, so promising a next run in the UI
  // would be a lie — and the library still hands back a window for some of
  // them (`"24:00"` resolves to tomorrow's midnight).
  if (unfireableScheduleReason(schedule) !== null) return null;
  // `windowToIso` is what keeps a window that is not a date (NaN from a
  // degenerate schedule, or an interval so large the next window is past the
  // end of `Date`) from throwing here and taking the whole state write down.
  return windowToIso(nextWindowAfter(toLibrarySchedule(schedule), Date.now() + 1));
}
