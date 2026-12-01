// Transpile the launcher's packaged copy of server/ and src/ from TypeScript to
// JS in place, so npm users start the server with plain node instead of tsx.
//
// In place, not into an outDir: the server locates prompts, package.json and
// server/build/*.mjs relative to import.meta.url, and every relative import
// already names the `.js` file, so a sibling `.js` keeps both working unchanged.

import { build } from "esbuild";
import typescript from "typescript";
import { readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const LAUNCHER_MANIFEST = new URL("../../packages/mulmoclaude/package.json", import.meta.url);

/** esbuild target for the lowest node the launcher's `engines` admits, e.g. `node24.15.0`. */
export function nodeTargetFor(enginesRange) {
  const floor = /\d[\d.]*/
    .exec(enginesRange ?? "")?.[0]
    .split(".")
    .filter((part) => part !== "")
    .join(".");
  if (!floor) throw new Error(`no node version in engines range: ${enginesRange}`);
  return `node${floor}`;
}

const NODE_TARGET = nodeTargetFor(JSON.parse(readFileSync(LAUNCHER_MANIFEST, "utf8")).engines?.node);

const isTsSource = (file) => file.endsWith(".ts") && !file.endsWith(".d.ts");

// A directory does not count: ESM resolution never looks for an index file.
const isFile = (target) => statSync(target, { throwIfNoEntry: false })?.isFile() === true;

/** Every `.ts` (not `.d.ts`) file under `dir`, recursively, as absolute paths. */
export function listTsSources(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && isTsSource(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

/**
 * Transpile every `.ts` under `dirs` to a `.js` beside it, then delete the `.ts`.
 * No bundling and no type information: safe because server/tsconfig.json sets
 * `isolatedModules`. `tsconfigRaw` pins the options so a tsconfig.json found by
 * walking up from the copy cannot change the output.
 */
export async function compileInPlace(rootDir, dirs) {
  const sources = dirs.flatMap((dir) => listTsSources(path.join(rootDir, dir)));
  await build({
    entryPoints: sources,
    outdir: rootDir,
    outbase: rootDir,
    bundle: false,
    format: "esm",
    platform: "node",
    target: NODE_TARGET,
    tsconfigRaw: {},
    logLevel: "warning",
  });
  sources.forEach((source) => rmSync(source));
  return sources.length;
}

/** The relative module specifiers `code` imports, re-exports or dynamically imports,
 *  read by TypeScript's own scanner so strings and comments never count. */
export function relativeSpecifiers(code) {
  return typescript
    .preProcessFile(code, true, true)
    .importedFiles.map((file) => file.fileName)
    .filter((specifier) => specifier.startsWith("./") || specifier.startsWith("../"));
}

// What plain node loads from a relative specifier without an import attribute.
const LOADABLE_EXTENSIONS = new Set([".js", ".mjs", ".cjs"]);

// Each path segment must exist under exactly this name: a case-insensitive
// publish machine resolves `./Foo.js` to `foo.js`, a Linux install does not.
function namesFileExactly(fromDir, specifier) {
  const target = specifier.split("/").reduce((dir, segment) => {
    if (dir === null) return null;
    if (segment === "." || segment === "..") return path.resolve(dir, segment);
    return namesIn(dir).includes(segment) ? path.join(dir, segment) : null;
  }, fromDir);
  return target !== null && isFile(target);
}

function namesIn(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/** Whether plain node can load `specifier` from a module in `fromDir`. */
export function isLoadableImport(fromDir, specifier) {
  return LOADABLE_EXTENSIONS.has(path.extname(specifier)) && namesFileExactly(fromDir, specifier);
}

/**
 * Follow relative imports from `entries` and return every one plain node cannot
 * load, as `{ importer, specifier }`: a missing file, a name whose case differs
 * from the file on disk, or a target that is not `.js`/`.mjs`/`.cjs`. A `.js`
 * import whose only target is a deleted `.ts` shows up here, including behind a
 * lazy `import()` that booting the server would not reach.
 */
export function findUnresolvedImports(entries) {
  const seen = new Set();
  const unresolved = [];
  const queue = entries.map((entry) => path.resolve(entry));
  while (queue.length > 0) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    relativeSpecifiers(readFileSync(file, "utf8")).forEach((specifier) => {
      if (isLoadableImport(path.dirname(file), specifier)) queue.push(path.resolve(path.dirname(file), specifier));
      else unresolved.push({ importer: file, specifier });
    });
  }
  return unresolved;
}
