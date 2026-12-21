// Every start refreshes the bundled skills and deletes the retired ones. Where their folder leads outside the workspace,
// neither may happen.
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import { syncActivePresetSkills, syncPresetSkills } from "../../src/workspace-setup/index.ts";
import { makeTempDir } from "../helpers/tempDir.js";

const addSkill = (dir: string, slug: string, text: string): void => {
  mkdirSync(path.join(dir, slug), { recursive: true });
  writeFileSync(path.join(dir, slug, "SKILL.md"), text);
};

describe("refreshing the bundled skills when their folder leads outside the workspace", () => {
  afterEach(() => configureWorkspaceBoundary(null));

  const syncs: [string, (sourceDir: string, linked: string) => unknown][] = [
    ["syncPresetSkills", (sourceDir, linked) => syncPresetSkills({ sourceDir, destDir: linked })],
    ["syncActivePresetSkills", (sourceDir, linked) => syncActivePresetSkills({ sourceDir, activeDir: linked })],
  ];
  syncs.forEach(([name, sync]) => {
    it(`${name} neither updates nor deletes anything there`, () => {
      const root = makeTempDir("presets-");
      const outside = makeTempDir("presets-elsewhere-");
      const sourceDir = makeTempDir("presets-source-");
      addSkill(sourceDir, "mc-kept", "new");
      addSkill(outside, "mc-kept", "old");
      addSkill(outside, "mc-retired", "old");
      const linked = path.join(root, "skills");
      symlinkSync(outside, linked, "junction");
      configureWorkspaceBoundary({ root, enforced: () => true });
      try {
        sync(sourceDir, linked);
      } catch (err) {
        assert.match(String(err), /outside the workspace/);
      }
      assert.deepEqual(readdirSync(outside).sort(), ["mc-kept", "mc-retired"]);
      assert.equal(readFileSync(path.join(outside, "mc-kept", "SKILL.md"), "utf-8"), "old");
    });
  });
});
