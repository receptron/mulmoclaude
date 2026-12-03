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
// Usage: node scripts/packages/check-loader-plugin-imports.mjs   (after `yarn build:packages`)
// Exit 0 = every marked plugin's View imports only what the import map provides.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { init, parse } from "es-module-lexer";

const REPO_ROOT = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const PLUGINS_DIR = path.join(REPO_ROOT, "packages", "plugins");
const VIEW_ENTRY = path.join("dist", "vue.js");

const IMPORTMAP = /<script\s+type="importmap"\s*>([\s\S]*?)<\/script>/;

/** The host's import map as [key, target] pairs; a target of null blocks its key. Throws when there is
 *  no import map. */
export function importmapEntries(html) {
  const match = IMPORTMAP.exec(html);
  if (!match) throw new Error('index.html has no <script type="importmap">');
  const parsed = JSON.parse(match[1]);
  return Object.entries(parsed.imports ?? {}).map(([key, target]) => [key, typeof target === "string" ? target : null]);
}

/** Whether the import map resolves `specifier`, as the browser decides: an exact key wins, otherwise
 *  the longest key ending in "/" that prefixes it; a match whose target is null blocks it. */
export function importmapResolves(specifier, entries) {
  const exact = entries.find(([key]) => key === specifier);
  if (exact) return exact[1] !== null;
  const prefixes = entries.filter(([key]) => key.endsWith("/") && specifier.startsWith(key)).sort(([left], [right]) => right.length - left.length);
  const [longest] = prefixes;
  return longest !== undefined && longest[1] !== null;
}

/** The keys that resolve to something, for the report line. */
export const providedKeys = (entries) => entries.filter(([, target]) => target !== null).map(([key]) => key);

// es-module-lexer reads the module the way the browser will: comments and strings are not imports,
// and a dynamic import whose specifier is computed comes back without a name.
const COMPUTED = Symbol("computed dynamic import");

/** Every module specifier a bundled ES module names, in order; a computed dynamic import is COMPUTED. */
// A dynamic import built from an expression comes back without a specifier, or, for a template
// literal, as a glob (`./x/*.js`) — neither names one module. A literal `*` is not a glob.
const isComputedEntry = (entry) => entry.type === "dynamic" && (typeof entry.specifier !== "string" || entry.glob);

// `import.meta` is listed by the lexer too, but names no module.
const namesAModule = (entry) => entry.type !== "import-meta";

export function moduleSpecifiers(source) {
  const [imports] = parse(source);
  return imports.filter(namesAModule).map((entry) => (isComputedEntry(entry) ? COMPUTED : entry.specifier));
}

export const isComputed = (specifier) => specifier === COMPUTED;

const isRelative = (specifier) => specifier.startsWith("./") || specifier.startsWith("../");
// URLs the browser fetches as they are; `node:` and other schemes it cannot load stay bare.
const URL_SCHEME = /^(?:https?|data|blob):/i;

/** What the import map must provide: neither relative, root-relative (`/x`) nor a URL (`https:`, `data:`). */
export const isBare = (specifier) => !isRelative(specifier) && !specifier.startsWith("/") && !URL_SCHEME.test(specifier);

// A chunk name may carry a query or a hash (`./chunk.js?v=1`); the file on disk does not.
const withoutQuery = (specifier) => {
  const cut = [specifier.indexOf("?"), specifier.indexOf("#")].filter((index) => index >= 0);
  return cut.length === 0 ? specifier : specifier.slice(0, Math.min(...cut));
};

/** The bare imports reachable from `entry` through relative imports, and how many dynamic imports could
 *  not be read (a computed specifier cannot be checked). `read` answers null for a missing file. */
export function bareImportsFrom(entry, read) {
  const seen = new Set();
  const bare = new Set();
  const computed = { count: 0 };
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    const source = read(file);
    if (source === null) return;
    moduleSpecifiers(source).forEach((specifier) => {
      if (isComputed(specifier)) computed.count += 1;
      else if (isRelative(specifier)) visit(path.resolve(path.dirname(file), withoutQuery(specifier)));
      else if (isBare(specifier)) bare.add(specifier);
    });
  };
  visit(entry);
  return { bare: [...bare].sort(), computedDynamicImports: computed.count };
}

/** The bare imports a View may not have: everything the import map does not provide. */
export const disallowedImports = (imports, entries) => imports.filter((specifier) => !importmapResolves(specifier, entries));

const readOrNull = (file) => (existsSync(file) ? readFileSync(file, "utf8") : null);

function markedPlugins() {
  return readdirSync(PLUGINS_DIR)
    .map((dir) => path.join(PLUGINS_DIR, dir))
    .filter((dir) => existsSync(path.join(dir, "package.json")))
    .map((dir) => ({ dir, pkg: JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) }))
    .filter(({ pkg }) => pkg.mulmoclaude?.loader === true);
}

function problemsOf({ dir, pkg }, entries) {
  const entry = path.join(dir, VIEW_ENTRY);
  if (!existsSync(entry)) return [];
  const { bare, computedDynamicImports } = bareImportsFrom(entry, readOrNull);
  const outside = disallowedImports(bare, entries).map((specifier) => `${pkg.name}: ${VIEW_ENTRY} imports "${specifier}"`);
  const computed =
    computedDynamicImports > 0
      ? [`${pkg.name}: ${VIEW_ENTRY} has ${computedDynamicImports} dynamic import(s) with a computed specifier, which this check cannot verify`]
      : [];
  return [...outside, ...computed];
}

async function main() {
  await init;
  const entries = importmapEntries(readFileSync(path.join(REPO_ROOT, "index.html"), "utf8"));
  const provided = providedKeys(entries);
  const problems = markedPlugins().flatMap((plugin) => problemsOf(plugin, entries));
  if (problems.length === 0) {
    console.log(`[loader-imports] OK — every loader plugin's View imports only ${provided.join(", ")}`);
    return 0;
  }
  console.error(`[loader-imports] ${problems.length} problem(s) the browser may hit for an installed plugin:`);
  problems.forEach((line) => console.error(`  ${line}`));
  console.error(`  The host's import map provides only: ${provided.join(", ")}. Bundle the module into the plugin instead of leaving it external.`);
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await main());
