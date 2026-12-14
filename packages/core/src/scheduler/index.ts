// @mulmoclaude/core/scheduler — the cron tick engine + persistence/catch-up
// adapter shared by MulmoClaude and MulmoTerminal. The engine
// (task-manager) and the @receptron/task-scheduler binding (adapter) are
// host-agnostic; the host injects its workspace root, atomic writer, and
// logger via `configureScheduler`, and supplies its OWN system tasks
// (journal / feeds / user-cron) to `initScheduler`. The package owns no
// task definitions and no routes — those stay host-side.
export {
  createTaskManager,
  type ITaskManager,
  type TaskDefinition,
  type TaskSchedule,
  type TaskRunContext,
  type TaskManagerOptions,
  type SchedulerLogger,
} from "./task-manager.js";
export {
  configureScheduler,
  initScheduler,
  applyScheduleOverride,
  getSchedulerLogs,
  getSchedulerTasks,
  getSchedulerTaskState,
  recordExternalRun,
  resetSchedulerForTesting,
  type SchedulerConfig,
  type SystemTaskDef,
} from "./adapter.js";
// Re-exported alongside `recordExternalRun` (its `trigger` argument) so hosts
// registering skill/user tasks import the whole surface from one place.
export { TASK_TRIGGERS, type TaskTrigger } from "@receptron/task-scheduler";
export {
  DEFAULT_SKILL_AGENT,
  SKILL_AGENTS,
  frontmatterString,
  isSkillAgent,
  parseSkillSchedule,
  readSkillScheduleMeta,
  type SkillAgent,
  type SkillScheduleMeta,
} from "./skill-schedule.js";
export { CLAIM_RETENTION_MS, SKILL_CLAIMS_DIR, claimDirName, claimScheduledWindow, pruneClaims, staleClaimNames } from "./skill-claim.js";
export { createWindowClaimer, type WindowClaimer } from "./window-claim.js";
export { isSameSchedule } from "./schedule-window.js";
export {
  createSkillScheduler,
  planSkillTasks,
  type ScheduledSkillTask,
  type SkillScheduleSource,
  type SkillScheduler,
  type SkillSchedulerDeps,
  type SkippedSkillSchedule,
} from "./skill-scheduler.js";
