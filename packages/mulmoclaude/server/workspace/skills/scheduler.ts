// Skill scheduling (#357 Phase 2). A skill whose SKILL.md frontmatter has
// `schedule:` is registered as `skill.<name>` and fires `/<name>` as a chat.
// Parsing, registration and the cross-host window claim live in
// `@mulmoclaude/core/scheduler` so MulmoTerminal reads the same frontmatter the
// same way; this file supplies MulmoClaude's skills, its chat and its logger.

import { readFile } from "node:fs/promises";
import { createSkillScheduler, type ScheduledSkillTask, type SkillScheduleSource, type SkillScheduler } from "@mulmoclaude/core/scheduler";
import { discoverSkills } from "./discovery.js";
import { parseSkillFrontmatter } from "./parser.js";
import type { Skill } from "./types.js";
import { isErrorWithCode } from "../../utils/types.js";
import type { ITaskManager, TaskSchedule } from "../../events/task-manager/index.js";
import type { TaskTrigger } from "../../events/scheduler-adapter.js";
import { fireScheduledChat } from "./scheduled-run.js";
import { log } from "../../system/logger/index.js";
import { DEFAULT_ROLE_ID } from "../../../src/config/roles.js";
import { SESSION_ORIGINS, type SessionOrigin } from "../../../src/types/session.js";

interface StartChatResult {
  kind: string;
  error?: string;
  status?: number;
}

export interface SkillSchedulerDeps {
  taskManager: ITaskManager;
  workspaceRoot: string;
  startChat: (params: { message: string; roleId: string; chatSessionId: string; origin?: SessionOrigin }) => Promise<StartChatResult>;
}

const SKILL_TASK_PREFIX = "skill.";
const LOG_SCOPE = "skills";

let scheduler: SkillScheduler<string> | null = null;
// Registering and refreshing take turns, each reading `scheduler` when its turn
// comes: a refresh queued behind a re-registration refreshes the new instance,
// and two re-registrations never both clear the same predecessor.
let hostQueue: Promise<unknown> = Promise.resolve();

function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = hostQueue.then(work, work);
  hostQueue = next.catch(() => undefined);
  return next;
}

export function registerScheduledSkills(deps: SkillSchedulerDeps): Promise<number> {
  return inTurn(async () => {
    // A second call replaces the first: its tasks are unregistered before the new
    // instance registers, or they would be orphaned on the task manager.
    if (scheduler) await scheduler.clear();
    scheduler = createHostScheduler(deps);
    return scheduler.refresh();
  });
}

function createHostScheduler(deps: SkillSchedulerDeps): SkillScheduler<string> {
  return createSkillScheduler({
    taskManager: deps.taskManager,
    listSources: () => listSkillSources(deps.workspaceRoot),
    // MulmoClaude starts Claude only, so a skill naming another agent is left
    // unregistered here — and so unclaimed, for a host that can run it.
    canRunAgent: (agent) => agent === "claude",
    dispatch: (task, trigger) => fireSkillTask(deps, task, trigger),
    log: {
      info: (message, data) => log.info(LOG_SCOPE, message, data),
      warn: (message, data) => log.warn(LOG_SCOPE, message, data),
      error: (message, data) => log.error(LOG_SCOPE, message, data),
    },
  });
}

/** Re-scan skills and update the registrations: safe after a skill is saved,
 *  updated or deleted. Serialised: concurrent calls queue behind the in-flight one. */
export function refreshScheduledSkills(): Promise<number> {
  return inTurn(async () => {
    if (!scheduler) {
      log.warn(LOG_SCOPE, "refreshScheduledSkills called before initial register");
      return 0;
    }
    return scheduler.refresh();
  });
}

// Plugin skills are excluded: installing a marketplace plugin must not
// register recurring work the user never asked for, and the schedule lives
// in frontmatter its author controls.
async function listSkillSources(workspaceRoot: string): Promise<SkillScheduleSource[]> {
  const skills = await discoverSkills({ workspaceRoot, includeClaudePlugins: false });
  const sources = await skills.reduce<Promise<SkillScheduleSource[]>>(async (previous, skill) => {
    const collected = await previous;
    const source = await readSkillSource(skill, workspaceRoot);
    return source ? [...collected, source] : collected;
  }, Promise.resolve([]));
  return sources;
}

// The description and the schedule both come from this one read: taking the
// description from discovery's earlier read could pair it with a newer schedule.
// A SKILL.md deleted (or no longer a skill) since discovery is simply gone; any
// other read failure fails the whole read, so the scheduler keeps what it has
// rather than dropping a skill it could not see this time.
async function readSkillSource(skill: Skill, workspaceRoot: string): Promise<SkillScheduleSource | null> {
  try {
    const rawSkillMd = await readFile(skill.path, "utf-8");
    const parsed = parseSkillFrontmatter(rawSkillMd);
    if (!parsed) return null;
    const description = `Scheduled skill: ${skill.name} — ${parsed.description}`;
    return { taskId: `${SKILL_TASK_PREFIX}${skill.name}`, name: skill.name, description, rawSkillMd, claimRoot: workspaceRoot };
  } catch (err) {
    if (isErrorWithCode(err) && err.code === "ENOENT") return null;
    throw err;
  }
}

// Dispatch `/skill-name` as a chat and record the run (history + last/next-run
// state) so it shows on the Automations page.
function fireSkillTask(deps: SkillSchedulerDeps, task: ScheduledSkillTask, trigger: TaskTrigger): Promise<string> {
  return fireScheduledChat({
    id: task.id,
    name: task.name,
    schedule: task.schedule,
    message: `/${task.name}`,
    roleId: task.roleId ?? DEFAULT_ROLE_ID,
    origin: SESSION_ORIGINS.skill,
    trigger,
    logScope: LOG_SCOPE,
    failureLabel: "scheduled skill",
    startChat: deps.startChat,
  });
}

/** All registered skill tasks, for the Automations list (origin: "skill"). */
export function getScheduledSkills(): { id: string; name: string; description: string; schedule: TaskSchedule }[] {
  return (scheduler?.list() ?? []).map(({ id, name, description, schedule }) => ({ id, name, description, schedule }));
}

/** Manually fire a registered skill task by its task-manager id (`skill.<name>`).
 *  Returns the spawned chat session id, or null if the id isn't a known skill. */
export async function runScheduledSkillNow(taskId: string): Promise<string | null> {
  return scheduler ? scheduler.runNow(taskId) : null;
}
