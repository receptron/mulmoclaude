// The check that a plugin the runtime loader serves to the browser imports only what index.html's
// import map provides (#3275).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { bareImportsFrom, disallowedImports, importmapKeys, moduleSpecifiers } from "../../../scripts/packages/check-loader-plugin-imports.mjs";

describe("importmapKeys", () => {
  it("reads the bare specifiers the host's import map provides", () => {
    const html = `<head><script type="importmap">\n{ "imports": { "vue": "/a.ts", "gui-chat-protocol/vue": "/b.ts" } }\n</script></head>`;
    assert.deepEqual(importmapKeys(html), ["vue", "gui-chat-protocol/vue"]);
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
      'export * from "echarts";',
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

  it("does not take a string that is not an import", () => {
    assert.deepEqual(moduleSpecifiers('const label = "from vue"; console.log("import x");'), []);
  });
});

describe("bareImportsFrom", () => {
  const files: Record<string, string> = {
    [path.resolve("/d/dist/vue.js")]: 'import { ref } from "vue";\nimport "./chunk.js";\nconst lazy = () => import("./lazy.js");',
    [path.resolve("/d/dist/chunk.js")]: 'import { definePlugin } from "gui-chat-protocol/vue";\nimport "./vue.js";',
    [path.resolve("/d/dist/lazy.js")]: 'import { marked } from "marked";',
  };
  const read = (file: string): string | null => files[file] ?? null;

  it("follows relative imports, static and dynamic, and collects the bare ones", () => {
    assert.deepEqual(bareImportsFrom(path.resolve("/d/dist/vue.js"), read), ["gui-chat-protocol/vue", "marked", "vue"]);
  });

  it("names what the import map does not provide", () => {
    const imports = bareImportsFrom(path.resolve("/d/dist/vue.js"), read);
    assert.deepEqual(disallowedImports(imports, ["vue", "gui-chat-protocol/vue"]), ["marked"]);
  });

  it("answers nothing for an entry that does not exist", () => {
    assert.deepEqual(bareImportsFrom(path.resolve("/d/dist/missing.js"), read), []);
  });
});
