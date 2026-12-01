// Where every relative import in the repo resolves to, so a move of files is
// checked by running rather than by reading: snapshot, move and rewrite,
// snapshot again, then compare the two under the rename map.
//
//   node scripts/mulmoclaude/importGraph.mjs snapshot > before.json
//   node scripts/mulmoclaude/importGraph.mjs rewrite renames.json      (after the git mv)
//   node scripts/mulmoclaude/importGraph.mjs compare before.json after.json renames.json
//
// A rename map is a JSON list of [fromPrefix, toPrefix] pairs, repo-relative, with
// a trailing slash for a directory: [["server/", "packages/mulmoclaude/server/"]].

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { moduleReferences } from "./compileServer.mjs";

const CODE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs", ".vue"];

// What tsx and Vite try for a specifier, in their order: as written, then the TS
// source behind a `.js` name, then the guesses an extensionless name gets.
const SOURCE_FOR_JS = { ".js": [".ts", ".tsx"], ".mjs": [".mts"], ".cjs": [".cts"] };
const GUESSED_SUFFIXES = [".ts", ".tsx", ".mts", ".js", ".mjs", ".vue", ".json", "/index.ts", "/index.js"];

const isRelative = (specifier) => specifier.startsWith("./") || specifier.startsWith("../");

/** Where the code is in `text`: each `<script>` body of a `.vue` file, or the whole file. */
export function codeRanges(file, text) {
  if (!file.endsWith(".vue")) return [{ start: 0, end: text.length }];
  const ranges = [];
  let from = text.indexOf("<script");
  while (from !== -1) {
    const open = text.indexOf(">", from);
    const close = open === -1 ? -1 : text.indexOf("</script>", open);
    if (close === -1) break;
    ranges.push({ start: open + 1, end: close });
    from = text.indexOf("<script", close);
  }
  return ranges;
}

/** Literal relative specifiers in `text`, in source order, each with its offsets in `text`. */
export function relativeReferences(file, text) {
  return codeRanges(file, text).flatMap(({ start, end }) =>
    moduleReferences(text.slice(start, end))
      .filter((reference) => !reference.computed && isRelative(reference.specifier))
      .map((reference) => ({ specifier: reference.specifier, start: start + reference.start, end: start + reference.end })),
  );
}

/**
 * The repo-relative file a relative `specifier` from `importer` loads under tsx/Vite
 * resolution, or null. Resolves against `tracked` (repo-relative paths) rather than
 * the disk, so build output left in the checkout cannot change the answer.
 */
export function resolveRelative(tracked, importer, specifier) {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier.split("?")[0]));
  const extension = path.posix.extname(base);
  const sources = (SOURCE_FOR_JS[extension] ?? []).map((source) => base.slice(0, -extension.length) + source);
  return [base, ...sources, ...GUESSED_SUFFIXES.map((suffix) => base + suffix)].find((candidate) => tracked.has(candidate)) ?? null;
}

/** Every tracked file under `root`, repo-relative. */
export function trackedFiles(root) {
  return execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 })
    .split("\n")
    .filter((file) => file !== "");
}

const isCode = (file) => CODE_EXTENSIONS.some((extension) => file.endsWith(extension)) && !file.endsWith(".d.ts");

/** `{ importer, specifier, target }` for each relative reference in the code among `files` (repo-relative); `target` is null when unresolved. */
export function snapshot(root, files) {
  const tracked = new Set(files);
  return files.filter(isCode).flatMap((file) =>
    relativeReferences(file, readFileSync(path.join(root, file), "utf8")).map(({ specifier }) => ({
      importer: file,
      specifier,
      target: resolveRelative(tracked, file, specifier),
    })),
  );
}

/** `file` under the rename map: the first matching prefix is replaced, anything else is unchanged. */
export function mapPath(renames, file) {
  const match = renames.find(([from]) => file === from.replace(/\/$/, "") || file.startsWith(from));
  return match ? match[1].replace(/\/$/, "") + file.slice(match[0].replace(/\/$/, "").length) : file;
}

const REFERENCE_GONE = "(reference gone)";

/**
 * How each reference in `before` fared in `after`: the renamed importer must hold
 * the same references in the same order, each resolving to the renamed target.
 * `changed` lists references that now load a different file or none (a failure);
 * `resolved` lists references unresolved before that now load a file, which a
 * move can legitimately cause and the caller must judge.
 */
export function compareSnapshots(before, after, renames) {
  const afterByImporter = Map.groupBy(after, ({ importer }) => importer);
  const outcomes = [...Map.groupBy(before, ({ importer }) => importer)].flatMap(([importer, references]) => {
    const moved = afterByImporter.get(mapPath(renames, importer)) ?? [];
    return references.map((reference, index) => {
      const expected = reference.target === null ? null : mapPath(renames, reference.target);
      const actual = index < moved.length ? moved[index].target : REFERENCE_GONE;
      return { importer, specifier: reference.specifier, expected, actual };
    });
  });
  return {
    changed: outcomes.filter(({ expected, actual }) => actual === REFERENCE_GONE || (expected !== null && expected !== actual)),
    resolved: outcomes.filter(({ expected, actual }) => expected === null && actual !== null && actual !== REFERENCE_GONE),
  };
}

/**
 * The specifier that keeps a reference naming the same path after the renames.
 * `importer` is its location BEFORE the move. The path the specifier literally names
 * (extensionless, `.js` or a directory) is mapped, so whatever resolution applied
 * before still applies to the same file after.
 */
export function rewriteSpecifier(renames, importer, specifier) {
  const named = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier));
  const fromDir = path.posix.dirname(mapPath(renames, importer));
  const relative = path.posix.relative(fromDir, mapPath(renames, named));
  return relative.startsWith(".") ? relative : `./${relative}`;
}

/** `text` of the file that was at `oldFile` before the move, with each relative specifier rewritten for its new place. */
export function rewriteText(renames, oldFile, text) {
  return relativeReferences(oldFile, text)
    .reverse()
    .reduce((result, { specifier, start, end }) => {
      const rewritten = rewriteSpecifier(renames, oldFile, specifier);
      return rewritten === specifier ? result : result.slice(0, start) + rewritten + result.slice(end);
    }, text);
}

/** The repo-relative file each current file was before the renames (the inverse map), or itself. */
function originalPath(renames, file) {
  const inverse = renames.map(([from, to]) => [to, from]);
  return mapPath(inverse, file);
}

/** Rewrite every tracked code file in place for the renames already applied on disk. Returns the files changed. */
export function rewriteTree(root, renames) {
  return trackedFiles(root)
    .filter(isCode)
    .filter((file) => {
      const absolute = path.join(root, file);
      const text = readFileSync(absolute, "utf8");
      const rewritten = rewriteText(renames, originalPath(renames, file), text);
      if (rewritten === text) return false;
      writeFileSync(absolute, rewritten);
      return true;
    });
}

function main([command, ...args]) {
  const root = process.cwd();
  const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
  if (command === "snapshot") {
    process.stdout.write(`${JSON.stringify(snapshot(root, trackedFiles(root)), null, 1)}\n`);
    return 0;
  }
  if (command === "rewrite") {
    const changed = rewriteTree(root, readJson(args[0]));
    console.log(`[import-graph] rewrote specifiers in ${changed.length} file(s)`);
    return 0;
  }
  if (command === "compare") {
    const [beforeFile, afterFile, renamesFile] = args;
    const { changed, resolved } = compareSnapshots(readJson(beforeFile), readJson(afterFile), readJson(renamesFile));
    resolved.forEach((outcome) => console.log(`note: now resolves ${JSON.stringify(outcome)}`));
    changed.forEach((outcome) => console.error(`changed ${JSON.stringify(outcome)}`));
    const summary = changed.length === 0 ? "OK — every resolved reference loads the same file under the renames" : `${changed.length} reference(s) changed`;
    console.log(`[import-graph] ${summary}`);
    return changed.length === 0 ? 0 : 1;
  }
  console.error("usage: importGraph.mjs snapshot | rewrite <renames.json> | compare <before.json> <after.json> <renames.json>");
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  process.exitCode = main(process.argv.slice(2));
}
