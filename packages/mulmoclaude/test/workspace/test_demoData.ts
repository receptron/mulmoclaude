import "../../server/workspace/collections/configure.js"; // configure @mulmoclaude/core/collection host binding for tests
import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { discoverCollections } from "@mulmoclaude/core/collection/server";
import { DEMO_COLLECTION_SLUG, DEMO_FILES } from "../../server/workspace/demo/demoFiles.js";
import { seedDemoFiles } from "../../server/utils/files/demo-io.js";

function workspace(context: TestContext): string {
  const dir = mkdtempSync(path.join(tmpdir(), "demo-data-"));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

describe("demo files", () => {
  it("are workspace-relative and stay inside it", () => {
    for (const file of DEMO_FILES) {
      assert.equal(path.isAbsolute(file.path), false, file.path);
      assert.equal(file.path.split("/").includes(".."), false, file.path);
      assert.ok(file.content.length > 0, file.path);
    }
    assert.equal(new Set(DEMO_FILES.map((file) => file.path)).size, DEMO_FILES.length);
  });
});

describe("seedDemoFiles", () => {
  it("writes every file into a fresh workspace, and the sample collection is discovered with its items", async (context) => {
    const root = workspace(context);
    const result = await seedDemoFiles(root, DEMO_FILES);
    assert.deepEqual(result, { created: DEMO_FILES.map((file) => file.path), skipped: [] });
    const collections = await discoverCollections({ workspaceRoot: root, userSkillsDir: null });
    const sample = collections.find((collection) => collection.slug === DEMO_COLLECTION_SLUG);
    assert.ok(sample, `discovered: ${JSON.stringify(collections.map((collection) => collection.slug))}`);
  });

  it("adds nothing the second time, and never overwrites a file already there", async (context) => {
    const root = workspace(context);
    mkdirSync(path.join(root, "data", "wiki"), { recursive: true });
    writeFileSync(path.join(root, "data", "wiki", "index.md"), "# My own index\n");
    const first = await seedDemoFiles(root, DEMO_FILES);
    assert.deepEqual(first.skipped, ["data/wiki/index.md"]);
    assert.equal(readFileSync(path.join(root, "data", "wiki", "index.md"), "utf8"), "# My own index\n");
    const second = await seedDemoFiles(root, DEMO_FILES);
    assert.deepEqual(second, { created: [], skipped: DEMO_FILES.map((file) => file.path) });
  });
});
