import { describe, it, after, mock } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import fsPromises, { mkdir, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SKILL_CLAIMS_DIR, claimDirName } from "@mulmoclaude/core/scheduler";
import type { ITaskManager, TaskDefinition } from "../../server/events/task-manager/index.js";
import { ONE_HOUR_MS, ONE_SECOND_MS } from "../../server/utils/time.js";

// The user skills dir is fixed when paths.ts is first imported, so it is pointed
// at an empty directory before the scheduler is loaded — otherwise the skills of
// whoever runs the suite would be registered alongside these.
const claudeConfigDir = mkdtempSync(join(tmpdir(), "skillsched-claude-"));
process.env.CLAUDE_CONFIG_DIR = claudeConfigDir;
const { getScheduledSkills, refreshScheduledSkills, registerScheduledSkills, runScheduledSkillNow } =
  await import("../../server/workspace/skills/scheduler.js");
const { projectSkillDir, projectSkillPath } = await import("../../server/workspace/skills/paths.js");

const NINE_AM_MS = Date.UTC(2026, 11, 14, 9, 0);

after(() => rmSync(claudeConfigDir, { recursive: true, force: true }));

function recordingTaskManager(): ITaskManager & { tasks: Map<string, TaskDefinition> } {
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
    updateSchedule: () => true,
    start: () => {},
    stop: () => {},
    tick: async () => {},
    listTasks: () => [],
  };
}

const skillText = (frontmatter: string): string => `---\n${frontmatter}\n---\n\nBody`;

async function writeSkill(root: string, name: string, frontmatter: string): Promise<void> {
  await mkdir(projectSkillDir(root, name), { recursive: true });
  await writeFile(projectSkillPath(root, name), skillText(`description: ${name}\n${frontmatter}`));
}

async function withWorkspace(body: (root: string) => Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "skillsched-ws-"));
  try {
    await body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const started = async () => ({ kind: "started" });

type ReadOverride = (readNumber: number) => Promise<string> | null;

// Runs `body` with fs.readFile answering reads of one skill's SKILL.md through
// `override` (null = the real file), and returns how many times that file was read.
async function withSkillReads(root: string, name: string, override: ReadOverride, body: () => Promise<void>): Promise<number> {
  const skillPath = projectSkillPath(root, name);
  const realReadFile = fsPromises.readFile;
  let reads = 0;
  const intercepted = mock.method(fsPromises, "readFile", (...args: Parameters<typeof realReadFile>) => {
    if (String(args[0]) !== skillPath) return realReadFile(...args);
    reads += 1;
    return override(reads) ?? realReadFile(...args);
  });
  syncBuiltinESMExports();
  try {
    await body();
  } finally {
    intercepted.mock.restore();
    syncBuiltinESMExports();
  }
  return reads;
}

describe("skill scheduler: agents and the cross-host claim (#3831)", () => {
  it("registers only the skills MulmoClaude can run, leaving the rest unclaimed for another host", () =>
    withWorkspace(async (root) => {
      await writeSkill(root, "mine", "schedule: interval 1h");
      await writeSkill(root, "explicit", "schedule: interval 1h\nagent: claude");
      await writeSkill(root, "for-codex", "schedule: interval 1h\nagent: codex");
      await writeSkill(root, "listed", "schedule: interval 1h\nagent: [claude]");
      await writeSkill(root, "unknown", "schedule: interval 1h\nagent: grok");
      const taskManager = recordingTaskManager();
      await registerScheduledSkills({ taskManager, workspaceRoot: root, startChat: started });
      assert.deepEqual([...taskManager.tasks.keys()].sort(), ["skill.explicit", "skill.mine"]);
    }));

  it("runs a window once across ticks at different moments in it, claiming it in the workspace", () =>
    withWorkspace(async (root) => {
      await writeSkill(root, "tick", "schedule: interval 1h\nroleId: researcher");
      const taskManager = recordingTaskManager();
      const messages: string[] = [];
      const roles: string[] = [];
      await registerScheduledSkills({
        taskManager,
        workspaceRoot: root,
        startChat: async (params) => {
          messages.push(params.message);
          roles.push(params.roleId);
          return { kind: "started" };
        },
      });
      const run = (nowMs: number) => taskManager.tasks.get("skill.tick")?.run({ taskId: "skill.tick", now: new Date(nowMs) });
      await run(NINE_AM_MS + 5 * ONE_SECOND_MS);
      await run(NINE_AM_MS + 50 * ONE_SECOND_MS);
      assert.deepEqual(messages, ["/tick"]);
      assert.deepEqual(roles, ["researcher"]);
      assert.deepEqual(readdirSync(join(root, SKILL_CLAIMS_DIR, claimDirName("skill.tick"))), [String(NINE_AM_MS)]);
      await run(NINE_AM_MS + ONE_HOUR_MS);
      assert.deepEqual(messages, ["/tick", "/tick"]);
    }));

  it("Run now does not claim a window", () =>
    withWorkspace(async (root) => {
      await writeSkill(root, "manual", "schedule: interval 1h");
      await registerScheduledSkills({ taskManager: recordingTaskManager(), workspaceRoot: root, startChat: started });
      assert.ok(await runScheduledSkillNow("skill.manual"));
      assert.equal(existsSync(join(root, SKILL_CLAIMS_DIR)), false);
    }));

  it("registering again replaces the earlier registrations instead of colliding with them", () =>
    withWorkspace(async (root) => {
      await writeSkill(root, "again", "schedule: interval 1h");
      const taskManager = recordingTaskManager();
      await registerScheduledSkills({ taskManager, workspaceRoot: root, startChat: started });
      assert.equal(await registerScheduledSkills({ taskManager, workspaceRoot: root, startChat: started }), 1);
      assert.deepEqual([...taskManager.tasks.keys()], ["skill.again"]);
    }));

  it("overlapping re-registrations and refreshes end on the last workspace, in both lists", async () => {
    const roots = [mkdtempSync(join(tmpdir(), "skillsched-a-")), mkdtempSync(join(tmpdir(), "skillsched-b-")), mkdtempSync(join(tmpdir(), "skillsched-c-"))];
    try {
      await Promise.all(roots.map((root, index) => writeSkill(root, `ws${index}`, "schedule: interval 1h")));
      const taskManager = recordingTaskManager();
      const [first, second, third] = roots;
      assert.ok(first && second && third);
      await registerScheduledSkills({ taskManager, workspaceRoot: first, startChat: started });
      await Promise.all([
        registerScheduledSkills({ taskManager, workspaceRoot: second, startChat: started }),
        refreshScheduledSkills(),
        registerScheduledSkills({ taskManager, workspaceRoot: third, startChat: started }),
        refreshScheduledSkills(),
      ]);
      assert.deepEqual([...taskManager.tasks.keys()], ["skill.ws2"]);
      assert.deepEqual(
        getScheduledSkills().map((skill) => skill.id),
        ["skill.ws2"],
      );
    } finally {
      roots.forEach((root) => rmSync(root, { recursive: true, force: true }));
    }
  });

  // Discovery reads each SKILL.md, then the scheduler reads it again for its schedule.
  // A failure on that second read must keep the skill, not drop it.
  it("a refresh whose read of a SKILL.md fails keeps the registration, and a retry reads the new schedule", () =>
    withWorkspace(async (root) => {
      await writeSkill(root, "steady", "schedule: interval 1h");
      const taskManager = recordingTaskManager();
      await registerScheduledSkills({ taskManager, workspaceRoot: root, startChat: started });
      const failSecondRead: ReadOverride = (readNumber) =>
        readNumber === 2 ? Promise.reject(Object.assign(new Error("EIO: i/o error"), { code: "EIO" })) : null;
      await withSkillReads(root, "steady", failSecondRead, async () => {
        await assert.rejects(refreshScheduledSkills(), /EIO/);
      });
      assert.deepEqual([...taskManager.tasks.keys()], ["skill.steady"]);
      assert.deepEqual(
        getScheduledSkills().map((skill) => skill.id),
        ["skill.steady"],
      );
      await writeSkill(root, "steady", "schedule: interval 2h");
      assert.equal(await refreshScheduledSkills(), 1);
      assert.deepEqual(taskManager.tasks.get("skill.steady")?.schedule, { type: "interval", intervalMs: 2 * ONE_HOUR_MS });
    }));

  // Discovery's read sees the old SKILL.md, the scheduler's read the new one: the
  // description must come from the same read as the schedule, not from discovery.
  it("takes a skill's description from the read its schedule came from", () =>
    withWorkspace(async (root) => {
      await writeSkill(root, "edited", "schedule: interval 2h");
      const staleFirstRead: ReadOverride = (readNumber) => (readNumber === 1 ? Promise.resolve(skillText("description: stale\nschedule: interval 1h")) : null);
      const reads = await withSkillReads(root, "edited", staleFirstRead, async () => {
        await registerScheduledSkills({ taskManager: recordingTaskManager(), workspaceRoot: root, startChat: started });
      });
      assert.equal(reads, 2);
      const [registered] = getScheduledSkills();
      assert.equal(registered?.description, "Scheduled skill: edited — edited");
      assert.deepEqual(registered?.schedule, { type: "interval", intervalMs: 2 * ONE_HOUR_MS });
    }));

  it("leaves out a skill whose second read has lost its description", () =>
    withWorkspace(async (root) => {
      await writeSkill(root, "emptied", "schedule: interval 1h");
      const taskManager = recordingTaskManager();
      const noDescription: ReadOverride = (readNumber) => (readNumber === 2 ? Promise.resolve(skillText("schedule: interval 1h")) : null);
      await withSkillReads(root, "emptied", noDescription, async () => {
        await registerScheduledSkills({ taskManager, workspaceRoot: root, startChat: started });
      });
      assert.deepEqual([...taskManager.tasks.keys()], []);
      assert.deepEqual(getScheduledSkills(), []);
    }));
});
