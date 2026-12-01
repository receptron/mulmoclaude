import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  compareSnapshots,
  mapPath,
  relativeReferences,
  resolveRelative,
  rewriteSpecifier,
  rewriteTree,
  snapshot,
  trackedFiles,
} from "../../../scripts/mulmoclaude/importGraph.mjs";

type Renames = [string, string][];

async function makeRepo(context: TestContext, files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "import-graph-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all(
    Object.entries(files).map(async ([relative, body]) => {
      await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
      await writeFile(path.join(root, relative), body);
    }),
  );
  execFileSync("git", ["init", "-q"], { cwd: root });
  execFileSync("git", ["add", "."], { cwd: root });
  return root;
}

const gitMove = (root: string, source: string, destination: string) => {
  execFileSync("mkdir", ["-p", path.dirname(path.join(root, destination))]);
  execFileSync("git", ["mv", source, destination], { cwd: root });
};

describe("resolveRelative", () => {
  const tracked = new Set(["a/b.ts", "a/c.vue", "a/dir/index.ts", "a/d.mts", "a/style.css", "a/plain.js"]);

  it("finds the TS source behind a .js name, the guesses for an extensionless one, and a directory index", () => {
    assert.equal(resolveRelative(tracked, "a/x.ts", "./b.js"), "a/b.ts");
    assert.equal(resolveRelative(tracked, "a/x.ts", "./b"), "a/b.ts");
    assert.equal(resolveRelative(tracked, "a/x.ts", "./c.vue"), "a/c.vue");
    assert.equal(resolveRelative(tracked, "a/x.ts", "./dir"), "a/dir/index.ts");
    assert.equal(resolveRelative(tracked, "a/x.ts", "./d.mjs"), "a/d.mts");
    assert.equal(resolveRelative(tracked, "a/x.ts", "./plain.js"), "a/plain.js");
  });

  it("drops a query and resolves across directories", () => {
    assert.equal(resolveRelative(tracked, "a/dir/y.ts", "../style.css?inline"), "a/style.css");
  });

  it("returns null for a file that is not tracked, however it would resolve on disk", () => {
    assert.equal(resolveRelative(tracked, "a/x.ts", "./missing.js"), null);
    assert.equal(resolveRelative(new Set(), "a/x.ts", "./b.js"), null);
  });
});

describe("relativeReferences", () => {
  it("reads only the script blocks of a .vue file, with offsets into the whole file", () => {
    const text = '<template><a href="./not-an-import.js" /></template>\n<script setup lang="ts">\nimport X from "./x.vue";\n</script>\n';
    const references = relativeReferences("c.vue", text);
    assert.deepEqual(
      references.map(({ specifier }) => specifier),
      ["./x.vue"],
    );
    const [first] = references;
    assert.ok(first, "the script block's import is found");
    assert.equal(text.slice(first.start, first.end), "./x.vue");
  });

  it("leaves package and computed specifiers out", () => {
    const text = 'import a from "vue";\nconst b = await import(`./${name}.js`);\nimport c from "../c.js";\n';
    assert.deepEqual(
      relativeReferences("x.ts", text).map(({ specifier }) => specifier),
      ["../c.js"],
    );
  });
});

describe("mapPath", () => {
  const renames: Renames = [
    ["test/scripts/", "test/scripts/"],
    ["test/one.ts", "test/one.ts"],
    ["server/", "pkg/server/"],
    ["test/", "pkg/test/"],
  ];

  it("applies the first matching prefix, so an identity entry keeps a subtree in place", () => {
    assert.equal(mapPath(renames, "server/a/b.ts"), "pkg/server/a/b.ts");
    assert.equal(mapPath(renames, "test/api/x.ts"), "pkg/test/api/x.ts");
    assert.equal(mapPath(renames, "test/scripts/x.ts"), "test/scripts/x.ts");
    assert.equal(mapPath(renames, "test/one.ts"), "test/one.ts");
  });

  it("maps the directory itself and leaves unrelated paths and look-alike prefixes alone", () => {
    assert.equal(mapPath(renames, "server"), "pkg/server");
    assert.equal(mapPath(renames, "servers/x.ts"), "servers/x.ts");
    assert.equal(mapPath(renames, "scripts/x.ts"), "scripts/x.ts");
  });
});

describe("rewriteSpecifier", () => {
  const renames: Renames = [
    ["server/", "pkg/server/"],
    ["src/", "pkg/src/"],
  ];

  it("leaves a reference alone when importer and target move together", () => {
    assert.equal(rewriteSpecifier(renames, "server/a.ts", "../src/b.js"), "../src/b.js");
  });

  it("rewrites the path when only one side moves, keeping the name exactly as written", () => {
    assert.equal(rewriteSpecifier(renames, "e2e/t.ts", "../src/b"), "../pkg/src/b");
    assert.equal(rewriteSpecifier(renames, "server/a.ts", "../scripts/c.mjs"), "../../scripts/c.mjs");
    assert.equal(rewriteSpecifier(renames, "e2e/t.ts", "../server/dir"), "../pkg/server/dir");
  });

  it("keeps a ./ prefix for a target in the same directory", () => {
    assert.equal(rewriteSpecifier([["a/", "b/"]], "x.ts", "./a/y.js"), "./b/y.js");
  });
});

describe("a move checked end to end", () => {
  const files = {
    "server/index.ts": 'import { b } from "../src/b.js";\nimport { tool } from "../scripts/tool.mjs";\nexport const a = b + tool;\n',
    "src/b.ts": "export const b = 1;\n",
    "src/view.vue": '<script setup lang="ts">\nimport { b } from "./b";\n</script>\n',
    "scripts/tool.mjs": "export const tool = 2;\n",
    "e2e/test.ts": 'import { a } from "../server/index.js";\nimport "../src/view.vue";\n',
  };
  const renames: Renames = [
    ["server/", "pkg/server/"],
    ["src/", "pkg/src/"],
  ];
  const move = (root: string) => {
    gitMove(root, "server", "pkg/server");
    gitMove(root, "src", "pkg/src");
  };

  it("finds nothing changed after the move plus the rewrite, and rewrites only references whose path moved", async (context) => {
    const root = await makeRepo(context, files);
    const before = snapshot(root, trackedFiles(root));
    move(root);
    const changedFiles = rewriteTree(root, renames).sort();
    const after = snapshot(root, trackedFiles(root));
    assert.deepEqual(compareSnapshots(before, after, renames), { changed: [], resolved: [] });
    assert.deepEqual(changedFiles, ["e2e/test.ts", "pkg/server/index.ts"]);
    assert.match(await readFile(path.join(root, "pkg/server/index.ts"), "utf8"), /"\.\.\/src\/b\.js".*\n.*"\.\.\/\.\.\/scripts\/tool\.mjs"/);
  });

  it("reports every reference a move breaks when the rewrite is skipped", async (context) => {
    const root = await makeRepo(context, files);
    const before = snapshot(root, trackedFiles(root));
    move(root);
    const { changed } = compareSnapshots(before, snapshot(root, trackedFiles(root)), renames);
    assert.deepEqual(changed.map(({ importer, specifier }) => `${importer} ${specifier}`).sort(), [
      "e2e/test.ts ../server/index.js",
      "e2e/test.ts ../src/view.vue",
      "server/index.ts ../scripts/tool.mjs",
    ]);
  });

  it("reports a reference that disappears, and one that newly resolves, separately", () => {
    const before = [
      { importer: "a.ts", specifier: "./b.js", target: "b.ts" },
      { importer: "a.ts", specifier: "./c.js", target: null },
      { importer: "d.ts", specifier: "./e.js", target: null },
    ];
    const after = [
      { importer: "a.ts", specifier: "./b.js", target: "b.ts" },
      { importer: "a.ts", specifier: "./c.js", target: "c.ts" },
    ];
    const { changed, resolved } = compareSnapshots(before, after, []);
    assert.deepEqual(
      changed.map(({ importer }) => importer),
      ["d.ts"],
    );
    assert.deepEqual(
      resolved.map(({ specifier }) => specifier),
      ["./c.js"],
    );
  });
});
