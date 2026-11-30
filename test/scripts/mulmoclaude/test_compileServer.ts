import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { compileInPlace, findUnresolvedImports, listTsSources, relativeSpecifiers } from "../../../scripts/mulmoclaude/compileServer.mjs";

async function makeTree(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), "compile-server-"));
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
    const code = ['import express from "express";', 'import fs from "node:fs";', 'const p = "./not-an-import.js";'].join("\n");
    assert.deepEqual(relativeSpecifiers(code), []);
  });
});

describe("compileInPlace", () => {
  it("writes a runnable .js beside each .ts and deletes the .ts", async () => {
    const root = await makeTree({
      "server/index.ts": 'import { double } from "./lib/math.js";\nexport const answer: number = double(21);\n',
      "server/lib/math.ts": "export const double = (value: number): number => value * 2;\n",
    });
    assert.equal(await compileInPlace(root, ["server"]), 2);
    assert.deepEqual(listTsSources(path.join(root, "server")), []);
    const compiled = await import(pathToFileURL(path.join(root, "server", "index.js")).href);
    assert.equal(compiled.answer, 42);
    await rm(root, { recursive: true, force: true });
  });

  it("drops type-only imports, so a types-only module need not exist at runtime", async () => {
    const root = await makeTree({
      "server/types.ts": "export interface Shape { size: number }\n",
      "server/use.ts": 'import { Shape } from "./types.js";\nexport const size = (shape: Shape): number => shape.size;\n',
    });
    await compileInPlace(root, ["server"]);
    assert.deepEqual(relativeSpecifiers(await readFile(path.join(root, "server", "use.js"), "utf8")), []);
    await rm(root, { recursive: true, force: true });
  });

  it("leaves .d.ts and .mjs files alone", async () => {
    const root = await makeTree({ "server/a.d.ts": "export declare const a: number;\n", "server/b.mjs": "export const b = 1;\n" });
    assert.equal(await compileInPlace(root, ["server"]), 0);
    assert.ok(existsSync(path.join(root, "server", "a.d.ts")));
    assert.ok(existsSync(path.join(root, "server", "b.mjs")));
    await rm(root, { recursive: true, force: true });
  });
});

describe("server-reachable sources", () => {
  // The launcher runs the compiled server with plain node, which — unlike tsx and
  // Vite — never guesses an extension. src/ is otherwise extensionless by habit,
  // so a new import there that the server reaches would only fail at pack time.
  const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
  const SERVER_ENTRIES = ["server/index.ts", "server/api/auth/clientTokenCli.ts"].map((entry) => path.join(REPO_ROOT, entry));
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
      relativeSpecifiers(await readFile(file, "utf8")).forEach((specifier) => {
        if (!/\.[a-z]+$/.test(specifier)) extensionless.push(`${path.relative(REPO_ROOT, file)}: ${specifier}`);
        const source = sourceFor(file, specifier);
        if (source) queue.push(source);
      });
    }
    assert.ok(seen.size > SERVER_ENTRIES.length, "the walk must reach past the entry points");
    assert.deepEqual(extensionless, [], "add the .js extension; the packaged server runs under plain node");
  });
});

describe("findUnresolvedImports", () => {
  it("returns nothing when every relative import, including a cycle, resolves", async () => {
    const root = await makeTree({ "a.js": 'import "./b.js";\n', "b.js": 'export * from "./a.js";\n' });
    assert.deepEqual(findUnresolvedImports([path.join(root, "a.js")]), []);
    await rm(root, { recursive: true, force: true });
  });

  it("reports a missing target behind a lazy import() that booting would not reach", async () => {
    const root = await makeTree({ "entry.js": 'import "./ok.js";\n', "ok.js": 'export const later = () => import("./gone.js");\n' });
    assert.deepEqual(findUnresolvedImports([path.join(root, "entry.js")]), [{ importer: path.join(root, "ok.js"), specifier: "./gone.js" }]);
    await rm(root, { recursive: true, force: true });
  });

  it("reports a .js import whose only target is a .ts source, and a directory import", async () => {
    const root = await makeTree({ "entry.js": 'import "./still-ts.js";\nimport "./dir";\n', "still-ts.ts": "export {};\n", "dir/index.js": "export {};\n" });
    const specifiers = findUnresolvedImports([path.join(root, "entry.js")]).map(({ specifier }) => specifier);
    assert.deepEqual(specifiers, ["./still-ts.js", "./dir"]);
    await rm(root, { recursive: true, force: true });
  });
});
