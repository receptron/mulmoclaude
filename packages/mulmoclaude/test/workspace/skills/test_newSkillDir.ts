import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createSkillDir } from "../../../server/workspace/skills/newSkillDir.js";
import { configureWorkspaceBoundary } from "@mulmoclaude/core/files";

// Allowed by the catalog slug rules, and within the 255-byte name limit only without anything added.
const LONG_NAME = 230;

describe("createSkillDir", () => {
  const place = { skills: "", dir: "" };

  beforeEach(() => {
    place.skills = mkdtempSync(path.join(tmpdir(), "new-skill-dir-"));
    place.dir = path.join(place.skills, "notes");
  });
  afterEach(() => rmSync(place.skills, { recursive: true, force: true }));

  it("creates the folder whole", async () => {
    assert.equal(await createSkillDir(place.dir, (dir) => writeFile(path.join(dir, "SKILL.md"), "mine")), true);
    assert.deepEqual(readdirSync(place.skills), ["notes"]);
    assert.equal(readFileSync(path.join(place.dir, "SKILL.md"), "utf-8"), "mine");
  });

  it("creates a folder whose name is near the length limit", async () => {
    const long = path.join(place.skills, "s".repeat(LONG_NAME));
    assert.equal(await createSkillDir(long, (dir) => writeFile(path.join(dir, "SKILL.md"), "mine")), true);
    assert.equal(readFileSync(path.join(long, "SKILL.md"), "utf-8"), "mine");
  });

  it("publishes nothing when the folder being filled is moved and made again", async () => {
    const moveMidway = async (dir: string): Promise<void> => {
      await writeFile(path.join(dir, "SKILL.md"), "mine");
      renameSync(dir, path.join(place.skills, "moved"));
      mkdirSync(dir);
      await writeFile(path.join(dir, "notes.md"), "part");
    };
    await assert.rejects(createSkillDir(place.dir, moveMidway), /moved or replaced/);
    assert.equal(readdirSync(place.skills).includes("notes"), false);
    assert.deepEqual(readdirSync(path.join(place.skills, "moved")), ["SKILL.md"]);
  });

  it("leaves nothing when filling fails", async () => {
    await assert.rejects(createSkillDir(place.dir, () => Promise.reject(new Error("no room"))));
    assert.deepEqual(readdirSync(place.skills), []);
  });

  it("keeps a skill saved under the name while filling, and fails or not, removes none of it", async () => {
    const saveMeanwhile = (fails: boolean) => async (dir: string) => {
      await writeFile(path.join(dir, "SKILL.md"), "from the catalog");
      mkdirSync(place.dir, { recursive: true });
      writeFileSync(path.join(place.dir, "SKILL.md"), "saved meanwhile");
      if (fails) throw new Error("copy failed");
    };
    await assert.rejects(createSkillDir(place.dir, saveMeanwhile(true)));
    assert.equal(readFileSync(path.join(place.dir, "SKILL.md"), "utf-8"), "saved meanwhile");
    assert.equal(await createSkillDir(path.join(place.skills, "other"), saveMeanwhile(false)), true);
    assert.equal(readFileSync(path.join(place.dir, "SKILL.md"), "utf-8"), "saved meanwhile");
    assert.deepEqual(readdirSync(place.skills).sort(), ["notes", "other"]);
  });

  it("fails, saving nothing, when the skills folder is pointed elsewhere while filling", async () => {
    const workspace = realpathSync.native(place.skills);
    ["first", "second"].forEach((name) => mkdirSync(path.join(workspace, name)));
    const skills = path.join(workspace, "skills");
    symlinkSync(path.join(workspace, "first"), skills, "junction");
    configureWorkspaceBoundary({ root: workspace, enforced: () => true });
    try {
      const repoint = async (dir: string): Promise<void> => {
        await writeFile(path.join(dir, "SKILL.md"), "from the catalog");
        unlinkSync(skills);
        symlinkSync(path.join(workspace, "second"), skills, "junction");
      };
      await assert.rejects(createSkillDir(path.join(skills, "notes"), repoint));
      assert.deepEqual([readdirSync(path.join(workspace, "first")), readdirSync(path.join(workspace, "second"))], [[], []]);
    } finally {
      configureWorkspaceBoundary(null);
    }
  });

  it("saves the first skill when the skills folder does not exist yet under a folder link", async () => {
    const workspace = realpathSync.native(place.skills);
    mkdirSync(path.join(workspace, "cfg"));
    symlinkSync(path.join(workspace, "cfg"), path.join(workspace, ".claude"), "junction");
    configureWorkspaceBoundary({ root: workspace, enforced: () => true });
    try {
      const notes = path.join(workspace, ".claude", "skills", "notes");
      assert.equal(await createSkillDir(notes, (dir) => writeFile(path.join(dir, "SKILL.md"), "mine")), true);
      assert.deepEqual(readdirSync(path.join(workspace, "cfg", "skills")), ["notes"]);
    } finally {
      configureWorkspaceBoundary(null);
    }
  });

  it("answers false when the name is taken while filling", async () => {
    const takeName = async (dir: string): Promise<void> => {
      await writeFile(path.join(dir, "SKILL.md"), "from the catalog");
      mkdirSync(place.dir);
      writeFileSync(path.join(place.dir, "SKILL.md"), "saved meanwhile");
    };
    assert.equal(await createSkillDir(place.dir, takeName), false);
    assert.equal(readFileSync(path.join(place.dir, "SKILL.md"), "utf-8"), "saved meanwhile");
    assert.deepEqual(readdirSync(place.skills), ["notes"]);
  });
});
