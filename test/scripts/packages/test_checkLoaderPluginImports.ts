// The check that a plugin the runtime loader serves to the browser imports only what index.html's
// import map provides (#3275).

import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { init } from "es-module-lexer";
import {
  bareImportsFrom,
  disallowedImports,
  importmapKeys,
  importmapResolves,
  isBare,
  isComputed,
  moduleSpecifiers,
} from "../../../scripts/packages/check-loader-plugin-imports.mjs";

before(async () => {
  await init;
});

describe("importmapKeys", () => {
  it("reads the bare specifiers the host's import map provides", () => {
    const html = `<head><script type="importmap">\n{ "imports": { "vue": "/a.ts", "gui-chat-protocol/vue": "/b.ts" } }\n</script></head>`;
    assert.deepEqual(importmapKeys(html), ["vue", "gui-chat-protocol/vue"]);
  });

  it("leaves out a key mapped to null, which blocks rather than provides it", () => {
    const html = `<script type="importmap">{ "imports": { "vue": "/a.ts", "blocked": null, "@scope/": "/scope/" } }</script>`;
    assert.deepEqual(importmapKeys(html), ["vue", "@scope/"]);
  });

  it("throws when there is no import map, rather than allowing nothing silently", () => {
    assert.throws(() => importmapKeys("<head></head>"), /no <script type="importmap">/);
  });
});

describe("moduleSpecifiers", () => {
  it("finds every import and export form a bundler emits", () => {
    const source = [
      'import { ref, computed } from "vue";',
      'import * as gcp from "gui-chat-protocol/vue";',
      'import Default from "./chunk-a.js";',
      'import "./style-side-effect.js";',
      'export { thing } from "./chunk-b.js";',
      'export * as ns from "echarts";',
      'const lazy = () => import("./lazy.js");',
      'import{a as b}from"marked";',
    ].join("\n");
    assert.deepEqual(moduleSpecifiers(source), [
      "vue",
      "gui-chat-protocol/vue",
      "./chunk-a.js",
      "./style-side-effect.js",
      "./chunk-b.js",
      "echarts",
      "./lazy.js",
      "marked",
    ]);
  });

  it("ignores comments and strings that look like imports", () => {
    const source = ['// import "commented";', '/* import x from "blocked"; */', 'const label = "import y from \\"str\\"";', "export const z = 1;"].join("\n");
    assert.deepEqual(moduleSpecifiers(source), []);
  });

  it("skips import.meta, which names no module", () => {
    assert.deepEqual(moduleSpecifiers('console.log(import.meta.url);\nimport { a } from "vue";'), ["vue"]);
  });

  it("marks a dynamic import whose specifier is computed", () => {
    const specifiers = moduleSpecifiers("const name = 'a'; import(`./chunks/${name}.js`);");
    assert.equal(specifiers.length, 1);
    assert.equal(isComputed(specifiers[0] ?? ""), true);
  });
});

describe("isBare", () => {
  it("is true only for what an import map would have to provide", () => {
    for (const specifier of ["vue", "@scope/pkg/sub", "node:fs"]) assert.equal(isBare(specifier), true, specifier);
    for (const specifier of ["./a.js", "../b.js", "/assets/c.js", "https://cdn.example/d.js", "data:text/javascript,export{}"])
      assert.equal(isBare(specifier), false, specifier);
  });
});

describe("importmapResolves", () => {
  it("matches an exact key, or a key ending in / as a prefix", () => {
    const keys = ["vue", "@scope/"];
    assert.equal(importmapResolves("vue", keys), true);
    assert.equal(importmapResolves("@scope/pkg/sub", keys), true);
    assert.equal(importmapResolves("vue/dist/x", keys), false, "an exact key is not a prefix");
    assert.equal(importmapResolves("@scopeX/pkg", keys), false);
    assert.deepEqual(disallowedImports(["@scope/pkg", "blocked", "vue"], keys), ["blocked"]);
  });
});

describe("bareImportsFrom", () => {
  const files: Record<string, string> = {
    [path.resolve("/d/dist/vue.js")]: 'import { ref } from "vue";\nimport "./chunk.js?v=3";\nconst lazy = () => import("./lazy.js");\nimport "/assets/x.js";',
    [path.resolve("/d/dist/chunk.js")]: 'import { definePlugin } from "gui-chat-protocol/vue";\nimport "./vue.js";',
    [path.resolve("/d/dist/lazy.js")]: 'import { marked } from "marked";\nconst k = "k"; import(`./x/${k}.js`);',
  };
  const read = (file: string): string | null => files[file] ?? null;

  it("follows relative imports (dropping a query), static and dynamic, and collects the bare ones", () => {
    assert.deepEqual(bareImportsFrom(path.resolve("/d/dist/vue.js"), read), { bare: ["gui-chat-protocol/vue", "marked", "vue"], computedDynamicImports: 1 });
  });

  it("names what the import map does not provide", () => {
    const { bare } = bareImportsFrom(path.resolve("/d/dist/vue.js"), read);
    assert.deepEqual(disallowedImports(bare, ["vue", "gui-chat-protocol/vue"]), ["marked"]);
  });

  it("answers nothing for an entry that does not exist", () => {
    assert.deepEqual(bareImportsFrom(path.resolve("/d/dist/missing.js"), read), { bare: [], computedDynamicImports: 0 });
  });
});
