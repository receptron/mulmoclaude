import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  candidateTargets,
  compareSnapshots,
  mapPath,
  relativeReferences,
  resolveRelative,
  resolvesThroughPackageJson,
  rewriteSpecifier,
  rewriteTree,
  snapshot,
  trackedFiles,
  validateRenames,
  type Reference,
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

async function gitMove(root: string, source: string, destination: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, destination)), { recursive: true });
  execFileSync("git", ["mv", source, destination], { cwd: root });
}

const reference = (importer: string, specifier: string, candidates: string[], viaPackageJson = false): Reference => ({
  importer,
  specifier,
  target: candidates[0] ?? null,
  named: path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier)),
  candidates,
  viaPackageJson,
});

describe("candidateTargets", () => {
  it("lists every file the specifier could load, whatever order a resolver tries them in", () => {
    const tracked = new Set(["a/helper.ts", "a/helper.js", "a/other.ts"]);
    assert.deepEqual(candidateTargets(tracked, "a/x.ts", "./helper"), ["a/helper.js", "a/helper.ts"]);
    assert.deepEqual(candidateTargets(tracked, "a/x.ts", "./helper.js"), ["a/helper.js", "a/helper.ts"]);
  });

  it("covers .jsx/.tsx, .mjs → .mts, and a directory's package.json and every index form", () => {
    const tracked = new Set(["a/view.tsx", "a/lib.mts", "a/d1/index.mjs", "a/d2/index.jsx", "a/d3/package.json", "a/d3/main.js"]);
    assert.deepEqual(candidateTargets(tracked, "a/x.ts", "./view.jsx"), ["a/view.tsx"]);
    assert.deepEqual(candidateTargets(tracked, "a/x.ts", "./lib.mjs"), ["a/lib.mts"]);
    assert.deepEqual(candidateTargets(tracked, "a/x.ts", "./d1"), ["a/d1/index.mjs"]);
    assert.deepEqual(candidateTargets(tracked, "a/x.ts", "./d2"), ["a/d2/index.jsx"]);
    assert.deepEqual(candidateTargets(tracked, "a/x.ts", "./d3"), ["a/d3/package.json"]);
  });

  it("resolves a trailing-slash specifier only as a directory", () => {
    const tracked = new Set(["a/dir.ts", "a/dir/index.ts"]);
    assert.deepEqual(candidateTargets(tracked, "a/x.ts", "./dir/"), ["a/dir/index.ts"]);
    assert.deepEqual(candidateTargets(tracked, "a/x.ts", "./dir"), ["a/dir.ts", "a/dir/index.ts"]);
  });

  it("finds the repo root's own package.json and index for a specifier naming the root", () => {
    assert.deepEqual(candidateTargets(new Set(["package.json", "index.ts"]), "a.ts", "./"), ["index.ts", "package.json"]);
    assert.deepEqual(candidateTargets(new Set(["package.json"]), "a/b.ts", ".."), ["package.json"]);
  });

  it("drops a query, and counts only tracked files", () => {
    assert.deepEqual(candidateTargets(new Set(["a/style.css"]), "a/dir/y.ts", "../style.css?inline"), ["a/style.css"]);
    assert.deepEqual(candidateTargets(new Set(), "a/x.ts", "./b.js"), []);
  });
});

describe("resolvesThroughPackageJson", () => {
  const tracked = new Set(["package.json", "pkg/package.json", "pkg/main.js"]);

  it("is true for a specifier naming a directory that holds a package.json, the root included", () => {
    assert.equal(resolvesThroughPackageJson(tracked, "a/x.ts", "../pkg"), true);
    assert.equal(resolvesThroughPackageJson(tracked, "a/x.ts", "../pkg/"), true);
    assert.equal(resolvesThroughPackageJson(tracked, "x.ts", "./"), true);
  });

  it("is false for the package.json file named directly, and for a directory without one", () => {
    assert.equal(resolvesThroughPackageJson(tracked, "x.ts", "./package.json"), false);
    assert.equal(resolvesThroughPackageJson(tracked, "x.ts", "./pkg/package.json"), false);
    assert.equal(resolvesThroughPackageJson(tracked, "x.ts", "./a"), false);
  });
});

describe("resolveRelative", () => {
  it("picks the file Vite tries first: the name as written, then .js before .ts", () => {
    const tracked = new Set(["a/helper.ts", "a/helper.js", "a/b.ts"]);
    assert.equal(resolveRelative(tracked, "a/x.ts", "./helper"), "a/helper.js");
    assert.equal(resolveRelative(tracked, "a/x.ts", "./b.js"), "a/b.ts");
    assert.equal(resolveRelative(tracked, "a/x.ts", "./missing.js"), null);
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

  it("ignores a <script> inside an HTML comment, and reads <script> and <script setup> in source order", () => {
    const text = [
      "<template><div /></template>",
      '<!-- <script> import x from "./commented.js"; </script> -->',
      '<script lang="ts">\nimport y from "./real.js";\n</script>',
      '<script setup lang="ts">\nimport z from "./z.vue";\n</script>',
      "",
    ].join("\n");
    const references = relativeReferences("c.vue", text);
    assert.deepEqual(
      references.map(({ specifier }) => specifier),
      ["./real.js", "./z.vue"],
    );
    references.forEach(({ specifier, start, end }) => assert.equal(text.slice(start, end), specifier));
  });

  it("throws on a block that loads its content from src, which it cannot read or rewrite", () => {
    [
      '<script src="./external.ts"></script>\n',
      '<template src="./t.html"></template>\n',
      '<template><div /></template>\n<style src="./s.css"></style>\n',
    ].forEach((text) => assert.throws(() => relativeReferences("c.vue", text), /src=.*not supported/, text));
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
    ["src/a.ts", "pkg/a.ts"],
    ["test/", "pkg/test/"],
  ];

  it("applies the first matching entry, so an identity entry keeps a subtree in place", () => {
    assert.equal(mapPath(renames, "server/a/b.ts"), "pkg/server/a/b.ts");
    assert.equal(mapPath(renames, "test/api/x.ts"), "pkg/test/api/x.ts");
    assert.equal(mapPath(renames, "test/scripts/x.ts"), "test/scripts/x.ts");
    assert.equal(mapPath(renames, "test/one.ts"), "test/one.ts");
  });

  it("matches a file entry exactly, and a directory entry by whole segments", () => {
    assert.equal(mapPath(renames, "src/a.ts"), "pkg/a.ts");
    assert.equal(mapPath(renames, "src/a.tsx"), "src/a.tsx");
    assert.equal(mapPath(renames, "server"), "pkg/server");
    assert.equal(mapPath(renames, "servers/x.ts"), "servers/x.ts");
  });
});

describe("validateRenames", () => {
  it("accepts distinct sources and destinations", () => {
    assert.doesNotThrow(() =>
      validateRenames([
        ["a/", "x/a/"],
        ["b.ts", "x/b.ts"],
      ]),
    );
  });

  it("rejects a source or destination used twice, and a directory mapped to a file", () => {
    assert.throws(
      () =>
        validateRenames([
          ["a/", "x/"],
          ["a/", "y/"],
        ]),
      /mapped twice/,
    );
    assert.throws(
      () =>
        validateRenames([
          ["a/", "x/"],
          ["b/", "x/"],
        ]),
      /two entries map/,
    );
    assert.throws(() => validateRenames([["a/", "x.ts"]]), /both be directories/);
  });

  it("rejects an entry inside another, among sources or destinations, identity carve-outs included", () => {
    const nested: Renames[] = [
      [
        ["a/", "x/"],
        ["a/b.ts", "y.ts"],
      ],
      [
        ["a/", "x/"],
        ["b.ts", "x/b.ts"],
      ],
      [
        ["test/scripts/", "test/scripts/"],
        ["test/", "pkg/test/"],
      ],
      [
        ["a/", "x/"],
        ["a/b/", "y/"],
      ],
    ];
    nested.forEach((renames) => assert.throws(() => validateRenames(renames), /contains/, JSON.stringify(renames)));
  });
});

describe("rewriteSpecifier", () => {
  const renames: Renames = [
    ["server/", "pkg/server/"],
    ["src/", "pkg/src/"],
  ];
  const none = new Set<string>();

  it("leaves a reference alone when importer and target move together, or nothing moves", () => {
    assert.equal(rewriteSpecifier(renames, none, "server/a.ts", "../src/b.js"), "../src/b.js");
    assert.equal(rewriteSpecifier([], none, "main.ts", "./.hidden/x.js"), "./.hidden/x.js");
  });

  it("rewrites the path when only one side moves, keeping the name exactly as written", () => {
    assert.equal(rewriteSpecifier(renames, none, "e2e/t.ts", "../src/b"), "../pkg/src/b");
    assert.equal(rewriteSpecifier(renames, none, "server/a.ts", "../scripts/c.mjs"), "../../scripts/c.mjs");
    assert.equal(rewriteSpecifier(renames, none, "e2e/t.ts", "../server/dir"), "../pkg/server/dir");
  });

  it("keeps a ./ prefix, a dot directory, a trailing slash and a query", () => {
    assert.equal(rewriteSpecifier([["a/", "b/"]], none, "x.ts", "./a/y.js"), "./b/y.js");
    assert.equal(rewriteSpecifier([["x.ts", "sub/x.ts"]], new Set(["x.ts"]), "x.ts", "./.hidden/y.js"), "../.hidden/y.js");
    assert.equal(rewriteSpecifier(renames, none, "e2e/t.ts", "../server/dir/"), "../pkg/server/dir/");
    assert.equal(rewriteSpecifier(renames, none, "e2e/t.ts", "../src/s.css?inline"), "../pkg/src/s.css?inline");
    assert.equal(rewriteSpecifier([["a/", "b/"]], none, "x.ts", "./a/y.js?raw?tail"), "./b/y.js?raw?tail");
  });

  it("follows a file renamed on its own through the files a .js or extensionless name loads", () => {
    const tracked = new Set(["src/b.ts", "main.ts"]);
    assert.equal(rewriteSpecifier([["src/b.ts", "pkg/b.ts"]], tracked, "main.ts", "./src/b.js"), "./pkg/b.js");
    assert.equal(rewriteSpecifier([["src/b.ts", "pkg/b.ts"]], tracked, "main.ts", "./src/b"), "./pkg/b");
  });

  it("throws rather than guess when a file is renamed to another name or its candidates move apart", () => {
    const tracked = new Set(["src/b.ts", "src/b.js"]);
    assert.throws(() => rewriteSpecifier([["src/b.ts", "pkg/c.ts"]], tracked, "main.ts", "./src/b.js"), /move apart or change name/);
    assert.throws(
      () =>
        rewriteSpecifier(
          [
            ["src/b.ts", "x/b.ts"],
            ["src/b.js", "y/b.js"],
          ],
          tracked,
          "main.ts",
          "./src/b",
        ),
      /move apart or change name/,
    );
  });
});

describe("compareSnapshots", () => {
  it("passes a reference whose candidates map to the same set, and one unresolved on both sides", () => {
    const before = [reference("a.ts", "./b.js", ["b.js", "b.ts"]), reference("a.ts", "./c.js", [])];
    const after = [reference("x/a.ts", "../b.js", ["b.js", "b.ts"]), reference("x/a.ts", "../c.js", [])];
    assert.deepEqual(compareSnapshots(before, after, [["a.ts", "x/a.ts"]]), { changed: [], resolved: [] });
  });

  it("fails when one candidate of several is left behind, a reference disappears, or a new importer appears", () => {
    const before = [reference("a.ts", "./b", ["b.js", "b.ts"]), reference("a.ts", "./c.js", ["c.ts"]), reference("d.ts", "./e.js", ["e.ts"])];
    const after = [reference("a.ts", "./b", ["b.js"]), reference("d.ts", "./e.js", ["e.ts"]), reference("new.ts", "./missing.js", [])];
    const { changed } = compareSnapshots(before, after, [["b.ts", "x/b.ts"]]);
    assert.deepEqual(
      changed.map(({ importer, specifier }) => `${importer} ${specifier}`),
      ["a.ts ./b", "a.ts ./c.js", "new.ts ./missing.js"],
    );
  });

  it("fails on a reference added to an existing importer, and on one resolved through a directory's package.json", () => {
    const grown = compareSnapshots([reference("a.ts", "./b.js", ["b.ts"])], [reference("a.ts", "./b.js", ["b.ts"]), reference("a.ts", "./extra.js", [])], []);
    assert.deepEqual(
      grown.changed.map(({ specifier }) => specifier),
      ["./extra.js"],
    );
    const viaPackage = compareSnapshots([reference("a.ts", "./pkg", ["pkg/package.json"], true)], [reference("a.ts", "./pkg", ["pkg/package.json"], true)], []);
    assert.deepEqual(
      viaPackage.changed.map(({ specifier }) => specifier),
      ["./pkg"],
    );
    const viaRootPackage = compareSnapshots([reference("a.ts", "./", ["package.json"], true)], [reference("a.ts", "./", ["package.json"], true)], []);
    assert.deepEqual(
      viaRootPackage.changed.map(({ specifier }) => specifier),
      ["./"],
    );
  });

  it("passes a direct import of a file named package.json, which names the file rather than a directory entry", () => {
    const before = [reference("a.ts", "./package.json", ["package.json"])];
    const after = [reference("x/a.ts", "../package.json", ["package.json"])];
    assert.deepEqual(compareSnapshots(before, after, [["a.ts", "x/a.ts"]]), { changed: [], resolved: [] });
  });

  it("fails when an unresolved reference becomes a different unresolved one, and passes when it only moves", () => {
    const swapped = compareSnapshots([reference("a.ts", "./old", [])], [reference("a.ts", "./new", [])], []);
    assert.deepEqual(
      swapped.changed.map(({ specifier }) => specifier),
      ["./old"],
    );
    const moved = compareSnapshots([reference("a.ts", "./gone.js", [])], [reference("x/a.ts", "./gone.js", [])], [["a.ts", "x/a.ts"]]);
    assert.deepEqual(moved.changed.length, 1, "./gone.js from x/a.ts names x/gone.js, not gone.js");
    const kept = compareSnapshots([reference("a.ts", "./gone.js", [])], [reference("x/a.ts", "../gone.js", [])], [["a.ts", "x/a.ts"]]);
    assert.deepEqual(kept, { changed: [], resolved: [] });
  });

  it("reports a reference that only now resolves separately from the failures", () => {
    const { changed, resolved } = compareSnapshots([reference("a.ts", "./c.js", [])], [reference("a.ts", "./c.js", ["c.ts"])], []);
    assert.deepEqual(changed, []);
    assert.deepEqual(
      resolved.map(({ specifier }) => specifier),
      ["./c.js"],
    );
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
  const move = async (root: string) => {
    await gitMove(root, "server", "pkg/server");
    await gitMove(root, "src", "pkg/src");
  };

  it("finds nothing changed after the move plus the rewrite, and rewrites only references whose path moved", async (context) => {
    const root = await makeRepo(context, files);
    const before = snapshot(root, trackedFiles(root));
    await move(root);
    const changedFiles = rewriteTree(root, renames).sort();
    const after = snapshot(root, trackedFiles(root));
    assert.deepEqual(compareSnapshots(before, after, renames), { changed: [], resolved: [] });
    assert.deepEqual(changedFiles, ["e2e/test.ts", "pkg/server/index.ts"]);
    assert.match(await readFile(path.join(root, "pkg/server/index.ts"), "utf8"), /"\.\.\/src\/b\.js".*\n.*"\.\.\/\.\.\/scripts\/tool\.mjs"/);
  });

  it("reports every reference a move breaks when the rewrite is skipped", async (context) => {
    const root = await makeRepo(context, files);
    const before = snapshot(root, trackedFiles(root));
    await move(root);
    const { changed } = compareSnapshots(before, snapshot(root, trackedFiles(root)), renames);
    assert.deepEqual(changed.map(({ importer, specifier }) => `${importer} ${specifier}`).sort(), [
      "e2e/test.ts ../server/index.js",
      "e2e/test.ts ../src/view.vue",
      "server/index.ts ../scripts/tool.mjs",
    ]);
  });

  it("writes nothing when any specifier cannot be rewritten", async (context) => {
    const root = await makeRepo(context, {
      "a.ts": 'import "./lib/b.js";\n',
      "z.ts": 'import "./lib/c";\n',
      "lib/b.ts": "export {};\n",
      "lib/c.ts": "export {};\n",
      "lib/c.js": "export {};\n",
    });
    await gitMove(root, "lib/b.ts", "moved/b.ts");
    await gitMove(root, "lib/c.ts", "x/c.ts");
    await gitMove(root, "lib/c.js", "y/c.js");
    const splitting: Renames = [
      ["lib/b.ts", "moved/b.ts"],
      ["lib/c.ts", "x/c.ts"],
      ["lib/c.js", "y/c.js"],
    ];
    assert.throws(() => rewriteTree(root, splitting), /move apart or change name/);
    assert.equal(await readFile(path.join(root, "a.ts"), "utf8"), 'import "./lib/b.js";\n');
  });

  it("refuses a rename map that does not invert for the files on disk", async (context) => {
    const root = await makeRepo(context, { "a/x.ts": "export {};\n", "b/y.ts": "export {};\n" });
    assert.throws(
      () =>
        rewriteTree(root, [
          ["a/", "b/"],
          ["b/", "c/"],
        ]),
      /does not invert/,
    );
  });
});
