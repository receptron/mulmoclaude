// The check that a plugin the runtime loader serves to the browser imports only what index.html's
// import map provides (#3275).

import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { init } from "es-module-lexer";
import {
  bareImportsFrom,
  disallowedImports,
  importmapEntries,
  importmapResolves,
  isBare,
  isComputed,
  isNodeBuiltin,
  isOutsideServerImport,
  moduleSpecifiers,
  providedKeys,
  requireSpecifiers,
  serverDisallowedImports,
} from "../../../scripts/packages/check-loader-plugin-imports.mjs";

before(async () => {
  await init;
});

describe("importmapEntries", () => {
  it("reads the import map as key/target pairs, null kept as null", () => {
    const html = `<head><script type="importmap">\n{ "imports": { "vue": "/a.ts", "blocked": null } }\n</script></head>`;
    assert.deepEqual(importmapEntries(html), [
      ["vue", "/a.ts"],
      ["blocked", null],
    ]);
  });

  it("throws when there is no import map, rather than allowing nothing silently", () => {
    assert.throws(() => importmapEntries("<head></head>"), /no <script type="importmap">/);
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

  it("keeps a literal asterisk as a specifier rather than a computed import", () => {
    const literal = "data:text/javascript,export default '*'";
    assert.deepEqual(moduleSpecifiers(`import(${JSON.stringify(literal)});`), [literal]);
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
  const entries: [string, string | null][] = [
    ["vue", "/vue.ts"],
    ["@scope/", "/scope/"],
    ["@scope/private/", null],
    ["@scope/private/ok", "/ok.ts"],
    ["blocked", null],
  ];

  it("resolves an exact key, or the longest prefix key, and honours null", () => {
    assert.equal(importmapResolves("vue", entries), true);
    assert.equal(importmapResolves("@scope/pkg", entries), true);
    assert.equal(importmapResolves("@scope/private/x", entries), false, "the longer null prefix blocks");
    assert.equal(importmapResolves("@scope/private/ok", entries), true, "an exact key beats the prefix");
    assert.equal(importmapResolves("blocked", entries), false);
    assert.equal(importmapResolves("vue/dist/x", entries), false, "an exact key is not a prefix");
    assert.equal(importmapResolves("@scopeX/pkg", entries), false);
  });

  it("names the imports the map does not resolve, and lists what it provides", () => {
    assert.deepEqual(disallowedImports(["@scope/pkg", "blocked", "vue", "marked"], entries), ["blocked", "marked"]);
    assert.deepEqual(providedKeys(entries), ["vue", "@scope/", "@scope/private/ok"]);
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
    assert.deepEqual(
      disallowedImports(bare, [
        ["vue", "/v"],
        ["gui-chat-protocol/vue", "/g"],
      ]),
      ["marked"],
    );
  });

  it("answers nothing for an entry that does not exist", () => {
    assert.deepEqual(bareImportsFrom(path.resolve("/d/dist/missing.js"), read), { bare: [], computedDynamicImports: 0 });
  });
});

describe("server side, loaded from the ledger", () => {
  it("allows Node's built-ins, with or without node:", () => {
    for (const specifier of ["node:fs", "node:fs/promises", "fs", "fs/promises", "os", "path", "node:test"])
      assert.equal(isNodeBuiltin(specifier), true, specifier);
  });

  it("refuses packages, look-alikes, and a node: name Node does not have", () => {
    for (const specifier of ["@mulmoclaude/core/google", "imapflow", "zod", "fs-extra", "os-name", "fsx/promises", "vue", "node:nonexistent", "node:", "test"])
      assert.equal(isNodeBuiltin(specifier), false, specifier);
  });

  it("counts every non-relative import as outside the plugin, paths and URLs included", () => {
    for (const specifier of ["imapflow", "/abs/x.js", "file:///x.js", "data:text/javascript,export{}", "node:fs"])
      assert.equal(isOutsideServerImport(specifier), true, specifier);
    for (const specifier of ["./chunk.js", "../x.js"]) assert.equal(isOutsideServerImport(specifier), false, specifier);
  });

  it("reads literal require calls, and a createRequire as a load it cannot follow", () => {
    const named = requireSpecifiers(['const a = require("imapflow");', "const b = require( './chunk.cjs' );", "require(`fs`);"].join(" "));
    assert.deepEqual(named, ["imapflow", "./chunk.cjs", "fs"]);
    const withCreate = requireSpecifiers('import { createRequire } from "node:module"; const r = createRequire(import.meta.url);');
    assert.equal(withCreate.length, 1);
    assert.equal(isComputed(withCreate[0] ?? ""), true);
  });

  it("walks a server entry with these rules, through relative imports and requires", () => {
    const files = new Map([
      ["/p/dist/index.js", 'import "./a.js"; import "node:os"; import x from "/etc/x.js";'],
      ["/p/dist/a.js", 'const m = require("mailparser"); const c = require("./c.cjs");'],
      ["/p/dist/c.cjs", 'require("nodemailer"); require("fs");'],
    ]);
    const result = bareImportsFrom(
      path.resolve("/p/dist/index.js"),
      (file) =>
        files.get(
          file
            .split(path.sep)
            .join("/")
            .replace(/^[A-Za-z]:/, ""),
        ) ?? null,
      {
        wanted: isOutsideServerImport,
        alsoLoads: requireSpecifiers,
      },
    );
    assert.deepEqual(serverDisallowedImports(result.bare), ["/etc/x.js", "mailparser", "nodemailer"]);
  });

  it("names what a server side may not import, keeping the order", () => {
    assert.deepEqual(serverDisallowedImports(["node:os", "imapflow", "fs", "@mulmoclaude/core/google"]), ["imapflow", "@mulmoclaude/core/google"]);
    assert.deepEqual(serverDisallowedImports([]), []);
  });
});
