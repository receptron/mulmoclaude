#!/usr/bin/env node
// Does every plugin the runtime loader serves to the browser import only what the host provides?
//
// A plugin marked `"mulmoclaude": { "loader": true }` in its package.json is loaded at run time, not
// bundled into the host: its View (`dist/vue.js` and the chunks it reaches) is dynamic-imported by the
// browser, which resolves a bare specifier only through the importmap in `index.html`. Any other bare
// import works in the host's own dev build — node_modules resolves it — and fails only for someone who
// installed the plugin (#3275). This reads the import map, walks each marked plugin's built View, and
// fails on a bare import the map does not provide.
//
// The server side (`dist/index.js`) is not checked yet: how the loader resolves its bare imports from
// the unpacked cache has to be established first.
//
// The specifiers are read from bundler output, whose import statements are regular; this is not a
// general JavaScript parser.
//
// Usage: node scripts/packages/check-loader-plugin-imports.mjs   (after `yarn build:packages`)
// Exit 0 = every marked plugin's View imports only what the import map provides.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const PLUGINS_DIR = path.join(REPO_ROOT, "packages", "plugins");
const VIEW_ENTRY = path.join("dist", "vue.js");

const IMPORTMAP = /<script\s+type="importmap"\s*>([\s\S]*?)<\/script>/;

/** The bare specifiers the host's import map provides. Throws when there is no import map. */
export function importmapKeys(html) {
  const match = IMPORTMAP.exec(html);
  if (!match) throw new Error('index.html has no <script type="importmap">');
  const parsed = JSON.parse(match[1]);
  return Object.keys(parsed.imports ?? {});
}

// Three simple, linear forms instead of one pattern that would backtrack: `… from "x"` (import and
// export), side-effect `import "x"`, and `import("x")` with a literal.
const FROM_FORM = /\bfrom\s*["']([^"']+)["']/g;
const SIDE_EFFECT_FORM = /\bimport\s*["']([^"']+)["']/g;
const DYNAMIC_FORM = /\bimport\(\s*["']([^"']+)["']\s*\)/g;

/** Every module specifier a bundled ES module names, in the order they appear. */
export function moduleSpecifiers(source) {
  return [FROM_FORM, SIDE_EFFECT_FORM, DYNAMIC_FORM]
    .flatMap((form) => [...source.matchAll(form)].map((match) => ({ at: match.index, specifier: match[1] })))
    .sort((left, right) => left.at - right.at)
    .map(({ specifier }) => specifier);
}

const isRelative = (specifier) => specifier.startsWith("./") || specifier.startsWith("../");

/** The bare imports reachable from `entry` through relative imports. `read` answers null for a missing file. */
export function bareImportsFrom(entry, read) {
  const seen = new Set();
  const bare = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = read(file);
    if (source === null) return;
    moduleSpecifiers(source).forEach((specifier) => {
      if (isRelative(specifier)) visit(path.resolve(path.dirname(file), specifier));
      else bare.add(specifier);
    });
  };
  visit(entry);
  return [...bare].sort();
}

/** The bare imports a View may not have: everything the import map does not provide. */
export const disallowedImports = (imports, provided) => imports.filter((specifier) => !provided.includes(specifier));

const readOrNull = (file) => (existsSync(file) ? readFileSync(file, "utf8") : null);

function markedPlugins() {
  return readdirSync(PLUGINS_DIR)
    .map((dir) => path.join(PLUGINS_DIR, dir))
    .filter((dir) => existsSync(path.join(dir, "package.json")))
    .map((dir) => ({ dir, pkg: JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) }))
    .filter(({ pkg }) => pkg.mulmoclaude?.loader === true);
}

function main() {
  const provided = importmapKeys(readFileSync(path.join(REPO_ROOT, "index.html"), "utf8"));
  const problems = markedPlugins().flatMap(({ dir, pkg }) => {
    const entry = path.join(dir, VIEW_ENTRY);
    if (!existsSync(entry)) return [];
    return disallowedImports(bareImportsFrom(entry, readOrNull), provided).map((specifier) => `${pkg.name}: ${VIEW_ENTRY} imports "${specifier}"`);
  });
  if (problems.length === 0) {
    console.log(`[loader-imports] OK — every loader plugin's View imports only ${provided.join(", ")}`);
    return 0;
  }
  console.error(`[loader-imports] ${problems.length} import(s) the browser cannot resolve for an installed plugin:`);
  problems.forEach((line) => console.error(`  ${line}`));
  console.error(`  The host's import map provides only: ${provided.join(", ")}. Bundle the module into the plugin instead of leaving it external.`);
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main());
