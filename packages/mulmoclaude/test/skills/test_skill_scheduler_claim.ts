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

async function writeSkill(root: string, name: string, frontmatter: string): Promise<void> {
  const dir = join(root, ".claude", "skills", name);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "SKILL.md"), `---\ndescription: ${name}\n${frontmatter}\n---\n\nBody`);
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
  it("a refresh whose read of a SKILL.md fails keeps the registration, and a retry reads it", () =>
    withWorkspace(async (root) => {
      await writeSkill(root, "steady", "schedule: interval 1h");
      const taskManager = recordingTaskManager();
      await registerScheduledSkills({ taskManager, workspaceRoot: root, startChat: started });
      const realReadFile = fsPromises.readFile;
      const readsOfSteady: string[] = [];
      const failing = mock.method(fsPromises, "readFile", (...args: Parameters<typeof realReadFile>) => {
        if (String(args[0]).includes(join("steady", "SKILL.md"))) {
          readsOfSteady.push("read");
          if (readsOfSteady.length === 2) return Promise.reject(Object.assign(new Error("EIO: i/o error"), { code: "EIO" }));
        }
        return realReadFile(...args);
      });
      syncBuiltinESMExports();
      try {
        await assert.rejects(refreshScheduledSkills(), /EIO/);
        assert.deepEqual([...taskManager.tasks.keys()], ["skill.steady"]);
        assert.deepEqual(
          getScheduledSkills().map((skill) => skill.id),
          ["skill.steady"],
        );
      } finally {
        failing.mock.restore();
        syncBuiltinESMExports();
      }
      await writeSkill(root, "steady", "schedule: interval 2h");
      assert.equal(await refreshScheduledSkills(), 1);
      assert.deepEqual(taskManager.tasks.get("skill.steady")?.schedule, { type: "interval", intervalMs: 2 * ONE_HOUR_MS });
    }));

  // Discovery's read sees the old SKILL.md, the scheduler's read the new one: the
  // description must come from the same read as the schedule, not from discovery.
  it("takes a skill's description from the read its schedule came from", () =>
    withWorkspace(async (root) => {
      await writeSkill(root, "edited", "schedule: interval 2h");
      const skillPath = join("edited", "SKILL.md");
      const realReadFile = fsPromises.readFile;
      let readsOfEdited = 0;
      const stale = mock.method(fsPromises, "readFile", (...args: Parameters<typeof realReadFile>) => {
        if (String(args[0]).includes(skillPath)) {
          readsOfEdited += 1;
          if (readsOfEdited === 1) return Promise.resolve("---\ndescription: stale\nschedule: interval 1h\n---\n\nBody");
        }
        return realReadFile(...args);
      });
      syncBuiltinESMExports();
      try {
        await registerScheduledSkills({ taskManager: recordingTaskManager(), workspaceRoot: root, startChat: started });
      } finally {
        stale.mock.restore();
        syncBuiltinESMExports();
      }
      assert.equal(readsOfEdited, 2);
      const [registered] = getScheduledSkills();
      assert.equal(registered?.description, "Scheduled skill: edited — edited");
      assert.deepEqual(registered?.schedule, { type: "interval", intervalMs: 2 * ONE_HOUR_MS });
    }));
});
