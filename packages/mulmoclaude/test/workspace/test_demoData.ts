import "../../server/workspace/collections/configure.js"; // configure @mulmoclaude/core/collection host binding for tests
import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { discoverCollections } from "@mulmoclaude/core/collection/server";
import { DEMO_COLLECTION_SLUG, demoFiles } from "../../server/workspace/demo/demoFiles.js";
import { demoFileTarget, seedDemoFiles } from "../../server/utils/files/demo-io.js";

const DATE = "2026-12-04";
const FILES = demoFiles(DATE);
const paths = FILES.map((file) => file.path);

function workspace(context: TestContext): string {
  const dir = mkdtempSync(path.join(tmpdir(), "demo-data-"));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const contentOf = (relativePath: string): string => FILES.find((file) => file.path === relativePath)?.content ?? "";

describe("demo files", () => {
  it("are workspace-relative, unique and stay inside it", () => {
    for (const file of FILES) {
      assert.notEqual(demoFileTarget("/ws", file.path), null, file.path);
      assert.ok(file.content.length > 0, file.path);
    }
    assert.equal(new Set(paths).size, FILES.length);
  });

  it("hold todo items the schema accepts", () => {
    const schema = JSON.parse(contentOf(`.claude/skills/${DEMO_COLLECTION_SLUG}/schema.json`));
    const items = paths.filter((item) => item.startsWith("data/sample-todos/items/")).map((item) => JSON.parse(contentOf(item)));
    assert.equal(items.length, 3);
    for (const item of items) {
      assert.equal(typeof item.text, "string");
      assert.ok(schema.fields.status.values.includes(item.status), item.status);
      assert.equal(paths.includes(`data/sample-todos/items/${item.id}.json`), true, item.id);
    }
  });

  it("date the wiki page's frontmatter and the index line, with matching tags", () => {
    const page = contentOf("data/wiki/pages/welcome-to-mulmoclaude.md");
    assert.match(page, /^---\ntitle: Welcome to MulmoClaude\ncreated: 2026-12-04\nupdated: 2026-12-04\ntags: \[sample, getting-started\]\n---\n/);
    assert.match(contentOf("data/wiki/index.md"), /\(pages\/welcome-to-mulmoclaude\.md\) — .* #sample #getting-started \(2026-12-04\)/);
  });
});

describe("demoFileTarget", () => {
  it("refuses a path that leaves the workspace or is not relative", () => {
    for (const bad of ["../x.md", "a/../../x.md", "/etc/x.md", "a//b.md", "", "..\\outside.md", "data\\..\\..\\x.md"])
      assert.equal(demoFileTarget("/ws", bad), null, bad);
    assert.equal(demoFileTarget("/ws", "data/x.md"), path.join("/ws", "data", "x.md"));
  });
});

describe("seedDemoFiles", () => {
  it("writes every file into a fresh workspace, and the sample collection is discovered", async (context) => {
    const root = workspace(context);
    const result = await seedDemoFiles(root, FILES);
    assert.deepEqual(result, { created: paths, skipped: [] });
    const collections = await discoverCollections({ workspaceRoot: realpathSync(root), userSkillsDir: null });
    assert.ok(collections.some((collection) => collection.slug === DEMO_COLLECTION_SLUG));
  });

  it("adds nothing the second time, and never overwrites a file already there", async (context) => {
    const root = workspace(context);
    mkdirSync(path.join(root, "data", "wiki"), { recursive: true });
    writeFileSync(path.join(root, "data", "wiki", "index.md"), "# My own index\n");
    const first = await seedDemoFiles(root, FILES);
    assert.deepEqual(first.skipped, ["data/wiki/index.md"]);
    assert.equal(readFileSync(path.join(root, "data", "wiki", "index.md"), "utf8"), "# My own index\n");
    assert.deepEqual(await seedDemoFiles(root, FILES), { created: [], skipped: paths });
  });

  it("creates each file once when two runs race, and overwrites nothing", async (context) => {
    const root = workspace(context);
    const [left, right] = await Promise.all([seedDemoFiles(root, FILES), seedDemoFiles(root, FILES)]);
    assert.deepEqual([...left.created, ...right.created].sort(), [...paths].sort());
    assert.deepEqual([...left.skipped, ...right.skipped].sort(), [...paths].sort());
  });
});

describe("seedDemoFiles — staying inside", () => {
  it(
    "creates nothing through a folder that links out of the workspace, and leaves no temp files",
    { skip: process.platform === "win32" ? "symlinks need privileges on Windows" : false },
    async (context) => {
      const root = workspace(context);
      const outside = workspace(context);
      const { symlinkSync, readdirSync } = await import("node:fs");
      symlinkSync(outside, path.join(root, "data"));
      await assert.rejects(seedDemoFiles(root, FILES), /leaves the workspace/);
      assert.deepEqual(readdirSync(outside), []);
    },
  );

  it(
    "makes no folder at the far end of a link found deeper down, nor a link where a folder is expected",
    { skip: process.platform === "win32" ? "symlinks need privileges on Windows" : false },
    async (context) => {
      const root = workspace(context);
      const outside = workspace(context);
      const { symlinkSync, readdirSync } = await import("node:fs");
      mkdirSync(path.join(root, "data"));
      symlinkSync(outside, path.join(root, "data", "wiki"));
      await assert.rejects(seedDemoFiles(root, FILES), /leaves the workspace/);
      assert.deepEqual(readdirSync(outside), []);
    },
  );

  it("leaves no temp file next to what it wrote", async (context) => {
    const root = workspace(context);
    await seedDemoFiles(root, FILES);
    const { readdirSync } = await import("node:fs");
    const all = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? all(path.join(dir, entry.name)) : [entry.name]));
    assert.deepEqual(
      all(root).filter((name) => name.endsWith(".demo-tmp")),
      [],
    );
  });
});
