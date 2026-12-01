import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  compileInPlace,
  computedRelativeSpecifiers,
  findUnresolvedImports,
  isLoadableImport,
  listTsSources,
  nodeTargetFor,
  relativeSpecifiers,
} from "../../../scripts/mulmoclaude/compileServer.mjs";

async function makeTree(context: TestContext, files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "compile-server-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  await Promise.all(
    Object.entries(files).map(async ([relative, body]) => {
      const file = path.join(root, relative);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body);
    }),
  );
  return root;
}

describe("relativeSpecifiers", () => {
  it("finds static, re-export, side-effect and dynamic relative imports", () => {
    const code = [
      'import { a } from "./a.js";',
      'export * from "../b.js";',
      'export { c } from "./c.mjs";',
      'import "./side.js";',
      'const lazy = await import("./lazy.js");',
      'const wrapped = await import(\n  "./wrapped.js"\n);',
    ].join("\n");
    assert.deepEqual(relativeSpecifiers(code), ["./a.js", "../b.js", "./c.mjs", "./side.js", "./lazy.js", "./wrapped.js"]);
  });

  it("ignores packages, node: builtins and non-import strings", () => {
    const code = [
      'import express from "express";',
      'import fs from "node:fs";',
      'const p = "./not-an-import.js";',
      "const q = 'import x from \"./in-a-string.js\"';",
      '// import "./line-comment.js";',
      '/* export * from "./block-comment.js"; */',
    ].join("\n");
    assert.deepEqual(relativeSpecifiers(code), []);
  });

  it("finds an import() with a comment between the parenthesis and the specifier", () => {
    assert.deepEqual(relativeSpecifiers('await import(/* @vite-ignore */ "./heavy.js");'), ["./heavy.js"]);
  });

  it("finds namespace re-exports, require() and substitution-free template imports", () => {
    const code = ['export * as ns from "./ns.js";', 'const cjs = require("./cjs.cjs");', "const t = await import(`./plain.js`);"].join("\n");
    assert.deepEqual(relativeSpecifiers(code), ["./ns.js", "./cjs.cjs", "./plain.js"]);
  });
});

describe("computedRelativeSpecifiers", () => {
  it("reports relative specifiers built at run time, by template or concatenation", () => {
    const code = ["const a = await import(`./${name}.js`);", 'const b = await import("../dir/" + name);', "const c = require(`./x/${y}`);"].join("\n");
    assert.equal(computedRelativeSpecifiers(code).length, 3);
  });

  it("leaves fully dynamic and non-relative computed specifiers alone", () => {
    const code = ["const a = await import(pluginUrl);", "const b = await import(`${base}/x.js`);", 'const c = await import("pkg/" + sub);'].join("\n");
    assert.deepEqual(computedRelativeSpecifiers(code), []);
  });
});

describe("compileInPlace", () => {
  it("writes a runnable .js beside each .ts and deletes the .ts", async (context) => {
    const root = await makeTree(context, {
      "server/index.ts": 'import { double } from "./lib/math.js";\nexport const answer: number = double(21);\n',
      "server/lib/math.ts": "export const double = (value: number): number => value * 2;\n",
    });
    assert.equal(await compileInPlace(root, ["server"]), 2);
    assert.deepEqual(listTsSources(path.join(root, "server")), []);
    // Pins the import scanner against what esbuild actually emits, so the pack-time check cannot pass vacuously.
    assert.deepEqual(relativeSpecifiers(await readFile(path.join(root, "server", "index.js"), "utf8")), ["./lib/math.js"]);
    const compiled = await import(pathToFileURL(path.join(root, "server", "index.js")).href);
    assert.equal(compiled.answer, 42);
  });

  it("drops type-only imports, so a types-only module need not exist at runtime", async (context) => {
    const root = await makeTree(context, {
      "server/types.ts": "export interface Shape { size: number }\n",
      "server/use.ts": 'import { Shape } from "./types.js";\nexport const size = (shape: Shape): number => shape.size;\n',
    });
    await compileInPlace(root, ["server"]);
    assert.deepEqual(relativeSpecifiers(await readFile(path.join(root, "server", "use.js"), "utf8")), []);
  });

  it("leaves .d.ts and .mjs files alone", async (context) => {
    const root = await makeTree(context, { "server/a.d.ts": "export declare const a: number;\n", "server/b.mjs": "export const b = 1;\n" });
    assert.equal(await compileInPlace(root, ["server"]), 0);
    assert.ok(existsSync(path.join(root, "server", "a.d.ts")));
    assert.ok(existsSync(path.join(root, "server", "b.mjs")));
  });
});

describe("isLoadableImport", () => {
  it("accepts .js, .mjs and .cjs files named exactly, through parent directories", async (context) => {
    const root = await makeTree(context, { "a/b.js": "", "a/c.mjs": "", "a/d.cjs": "", "e/f.js": "" });
    const from = path.join(root, "e");
    assert.equal(isLoadableImport(from, "../a/b.js"), true);
    assert.equal(isLoadableImport(from, "../a/c.mjs"), true);
    assert.equal(isLoadableImport(from, "../a/d.cjs"), true);
    assert.equal(isLoadableImport(from, "./f.js"), true);
  });

  it("rejects other extensions, case mismatches anywhere in the path, and directories", async (context) => {
    const root = await makeTree(context, { "a/b.js": "", "a/x.ts": "", "a/y.json": "" });
    assert.equal(isLoadableImport(root, "./a/x.ts"), false);
    assert.equal(isLoadableImport(root, "./a/y.json"), false);
    assert.equal(isLoadableImport(root, "./A/b.js"), false);
    assert.equal(isLoadableImport(root, "./a/B.js"), false);
    assert.equal(isLoadableImport(root, "./a"), false);
    assert.equal(isLoadableImport(root, "./missing/b.js"), false);
  });
});

describe("nodeTargetFor", () => {
  it("takes the lowest version an engines range admits", () => {
    assert.equal(nodeTargetFor("^24.15.0 || >=26.0.0"), "node24.15.0");
    assert.equal(nodeTargetFor(">=22"), "node22");
  });

  it("throws on a range with no version rather than compiling for an unknown target", () => {
    assert.throws(() => nodeTargetFor(undefined), /no node version/);
    assert.throws(() => nodeTargetFor("*"), /no node version/);
  });
});

describe("server-reachable sources", () => {
  // The launcher runs the compiled server with plain node, which — unlike tsx and
  // Vite — never guesses an extension. src/ is otherwise extensionless by habit,
  // so a new import there that the server reaches would only fail at pack time.
  const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
  const SERVER_ENTRIES = ["packages/mulmoclaude/server/index.ts", "packages/mulmoclaude/server/api/auth/clientTokenCli.ts"].map((entry) =>
    path.join(REPO_ROOT, entry),
  );
  // An extname test, not "ends in .something": `./useFileTree.helpers` has a dot and still no extension.
  const LOADABLE_EXTENSIONS = new Set([".js", ".mjs", ".cjs"]);
  const sourceFor = (importer: string, specifier: string) => {
    const target = path.resolve(path.dirname(importer), specifier);
    // `${target}.ts` keeps the walk going past an extensionless import, so one miss cannot hide those behind it.
    return [target, target.replace(/\.js$/, ".ts"), `${target}.ts`].find((candidate) => existsSync(candidate) && candidate.endsWith(".ts")) ?? null;
  };

  it("name the file every relative import loads", async () => {
    const seen = new Set<string>();
    const extensionless: string[] = [];
    const queue = [...SERVER_ENTRIES];
    while (queue.length > 0) {
      const file = queue.shift() ?? "";
      if (seen.has(file)) continue;
      seen.add(file);
      const code = await readFile(file, "utf8");
      computedRelativeSpecifiers(code).forEach((specifier) => extensionless.push(`${path.relative(REPO_ROOT, file)}: computed ${specifier}`));
      relativeSpecifiers(code).forEach((specifier) => {
        if (!LOADABLE_EXTENSIONS.has(path.extname(specifier))) extensionless.push(`${path.relative(REPO_ROOT, file)}: ${specifier}`);
        const source = sourceFor(file, specifier);
        if (source) queue.push(source);
      });
    }
    assert.ok(seen.size > SERVER_ENTRIES.length, "the walk must reach past the entry points");
    assert.deepEqual(extensionless, [], "add the .js extension; the packaged server runs under plain node");
  });
});

describe("findUnresolvedImports", () => {
  it("returns nothing when every relative import, including a cycle, resolves", async (context) => {
    const root = await makeTree(context, { "a.js": 'import "./b.js";\n', "b.js": 'export * from "./a.js";\n' });
    assert.deepEqual(findUnresolvedImports(root, [path.join(root, "a.js")]), []);
  });

  it("reports a missing target behind a lazy import() that booting would not reach", async (context) => {
    const root = await makeTree(context, { "entry.js": 'import "./ok.js";\n', "ok.js": 'export const later = () => import("./gone.js");\n' });
    assert.deepEqual(findUnresolvedImports(root, [path.join(root, "entry.js")]), [{ importer: path.join(root, "ok.js"), specifier: "./gone.js" }]);
  });

  it("reports a wrong-case name, a JSON import and a missing directory, which plain node cannot load", async (context) => {
    const root = await makeTree(context, {
      "entry.js": 'import "./Lib/util.js";\nimport data from "./data.json" with { type: "json" };\nimport "./gone/x.js";\nimport "./lib/util.js";\n',
      "lib/util.js": "export {};\n",
      "data.json": "{}\n",
    });
    const specifiers = findUnresolvedImports(root, [path.join(root, "entry.js")]).map(({ specifier }) => specifier);
    assert.deepEqual(specifiers, ["./Lib/util.js", "./data.json", "./gone/x.js"]);
  });

  it("reports a target outside the package root, by .. or through a symlink", async (context) => {
    const outer = await makeTree(context, { "outside.js": "export {};\n", "pkg/entry.js": 'import "../outside.js";\nimport "./linked.js";\n' });
    const root = path.join(outer, "pkg");
    await symlink(path.join(outer, "outside.js"), path.join(root, "linked.js"));
    const specifiers = findUnresolvedImports(root, [path.join(root, "entry.js")]).map(({ specifier }) => specifier);
    assert.deepEqual(specifiers, ["../outside.js", "./linked.js"]);
  });

  it("follows .. inside the root, and a symlink whose target stays inside it", async (context) => {
    const root = await makeTree(context, { "a/entry.js": 'import "../b/x.js";\nimport "../link.js";\n', "b/x.js": "export {};\n" });
    await symlink(path.join(root, "b", "x.js"), path.join(root, "link.js"));
    assert.deepEqual(findUnresolvedImports(root, [path.join(root, "a", "entry.js")]), []);
  });

  it("reports a relative specifier built at run time, which it cannot follow", async (context) => {
    const root = await makeTree(context, { "entry.js": "export const load = (name) => import(`./plugins/${name}.js`);\n" });
    const specifiers = findUnresolvedImports(root, [path.join(root, "entry.js")]).map(({ specifier }) => specifier);
    assert.deepEqual(specifiers, ["`./plugins/${name}.js`"]);
  });

  it("reports a .js import whose only target is a .ts source, and a directory import", async (context) => {
    const root = await makeTree(context, {
      "entry.js": 'import "./still-ts.js";\nimport "./dir";\n',
      "still-ts.ts": "export {};\n",
      "dir/index.js": "export {};\n",
    });
    const specifiers = findUnresolvedImports(root, [path.join(root, "entry.js")]).map(({ specifier }) => specifier);
    assert.deepEqual(specifiers, ["./still-ts.js", "./dir"]);
  });
});
