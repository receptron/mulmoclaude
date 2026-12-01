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
import { fileURLToPath } from "node:url";
import { parse as parseSfc } from "vue/compiler-sfc";
import { moduleReferences } from "./compileServer.mjs";

const CODE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs", ".vue"];

// Every file tsx, Vite or node could load for a specifier: as written, the TS source
// behind a `.js` name, each extension an extensionless name may get, and a directory's
// package.json or index. Recording all of them, not the one a given resolver picks
// first, keeps the check independent of resolver order: a move is sound when the set of
// files that could serve each specifier is the same set, renamed.
const SOURCE_FOR_JS = { ".js": [".ts", ".tsx"], ".jsx": [".tsx"], ".mjs": [".mts"], ".cjs": [".cts"] };
const RESOLVABLE_EXTENSIONS = [".mjs", ".js", ".mts", ".ts", ".jsx", ".tsx", ".json", ".vue", ".cjs", ".cts"];
const DIRECTORY_ENTRIES = ["package.json", ...RESOLVABLE_EXTENSIONS.map((extension) => `index${extension}`)];

const isRelative = (specifier) => specifier.startsWith("./") || specifier.startsWith("../");

/**
 * Where the code is in `text`: the `<script>` and `<script setup>` bodies of a `.vue`
 * file, found by Vue's own SFC parser so a `<script>` inside a comment or a string is
 * not one; the whole file otherwise. A `.vue` file the parser rejects, or one with a
 * block that loads its content from `src`, throws.
 */
export function codeRanges(file, text) {
  if (!file.endsWith(".vue")) return [{ start: 0, end: text.length }];
  const { descriptor, errors } = parseSfc(text, { filename: file });
  if (errors.length > 0) throw new Error(`cannot parse ${file}: ${errors[0].message}`);
  // A block's `src` attribute names another file from markup the scanner does not read
  // or rewrite, so the proof cannot cover it. None exists today; one arriving fails loudly.
  const external = [descriptor.template, descriptor.script, descriptor.scriptSetup, ...descriptor.styles, ...descriptor.customBlocks].find(
    (block) => block?.src,
  );
  if (external) throw new Error(`${file}: <${external.type} src="${external.src}"> is not supported by the import graph`);
  return [descriptor.script, descriptor.scriptSetup]
    .filter((block) => block !== null)
    .map((block) => ({ start: block.loc.start.offset, end: block.loc.end.offset }))
    .sort((left, right) => left.start - right.start);
}

/** Literal relative specifiers in `text`, in source order, each with its offsets in `text`. */
export function relativeReferences(file, text) {
  return codeRanges(file, text).flatMap(({ start, end }) =>
    moduleReferences(text.slice(start, end))
      .filter((reference) => !reference.computed && isRelative(reference.specifier))
      .map((reference) => ({ specifier: reference.specifier, start: start + reference.start, end: start + reference.end })),
  );
}

/** A specifier split at its first `?`: the path, and the query with its `?` (empty when none), kept whole. */
function splitQuery(specifier) {
  const at = specifier.indexOf("?");
  return at === -1 ? { path: specifier, query: "" } : { path: specifier.slice(0, at), query: specifier.slice(at) };
}

/** The path `specifier` names from `importer`, repo-relative, and whether it was written as a directory (`./dir/`). */
function namedPath(importer, specifier) {
  const bare = splitQuery(specifier).path;
  return { named: path.posix.normalize(path.posix.join(path.posix.dirname(importer), bare)).replace(/\/$/, ""), isDirectory: bare.endsWith("/") };
}

/** Every path `specifier` could load, most preferred first (as Vite orders them). */
function candidatePaths(importer, specifier) {
  const { named, isDirectory } = namedPath(importer, specifier);
  const extension = path.posix.extname(named);
  const sources = (SOURCE_FOR_JS[extension] ?? []).map((source) => named.slice(0, -extension.length) + source);
  const asFile = isDirectory ? [] : [named, ...sources, ...RESOLVABLE_EXTENSIONS.map((guess) => named + guess)];
  // `join` rather than `+`: a specifier naming the repo root (`./`) has `named` ".", and the tracked list spells its files without `./`.
  return [...asFile, ...DIRECTORY_ENTRIES.map((entry) => path.posix.join(named, entry))];
}

/**
 * Every tracked file a relative `specifier` from `importer` could load, sorted, repo-relative.
 * Resolves against `tracked` rather than the disk, so build output left in the checkout
 * cannot change the answer.
 */
export function candidateTargets(tracked, importer, specifier) {
  return [...new Set(candidatePaths(importer, specifier).filter((candidate) => tracked.has(candidate)))].sort();
}

/**
 * Whether `specifier` names a directory holding a tracked package.json, so a resolver
 * would load the entry that file names. Decided from the named path, not from a file
 * name: `import "../package.json"` names the file itself and is an ordinary candidate.
 */
export function resolvesThroughPackageJson(tracked, importer, specifier) {
  return tracked.has(path.posix.join(namedPath(importer, specifier).named, "package.json"));
}

/** The candidate Vite/tsx would pick first, for reading a snapshot; null when there is none. */
export function resolveRelative(tracked, importer, specifier) {
  return candidatePaths(importer, specifier).find((candidate) => tracked.has(candidate)) ?? null;
}

/** Every tracked file under `root`, repo-relative. */
export function trackedFiles(root) {
  return execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 })
    .split("\n")
    .filter((file) => file !== "");
}

const isCode = (file) => CODE_EXTENSIONS.some((extension) => file.endsWith(extension)) && !file.endsWith(".d.ts");

/** `{ importer, specifier, target, candidates }` for each relative reference in the code among `files` (repo-relative). */
export function snapshot(root, files) {
  const tracked = new Set(files);
  return files.filter(isCode).flatMap((file) =>
    relativeReferences(file, readFileSync(path.join(root, file), "utf8")).map(({ specifier }) => ({
      importer: file,
      specifier,
      target: resolveRelative(tracked, file, specifier),
      named: namedPath(file, specifier).named,
      candidates: candidateTargets(tracked, file, specifier),
      viaPackageJson: resolvesThroughPackageJson(tracked, file, specifier),
    })),
  );
}

const isDirectoryEntry = (from) => from.endsWith("/");

/** `file` under the rename map. A `dir/` entry maps the directory and everything under it; any other entry maps only that exact file. The first match wins. */
export function mapPath(renames, file) {
  const match = renames.find(([from]) => (isDirectoryEntry(from) ? file === from.slice(0, -1) || file.startsWith(from) : file === from));
  if (!match) return file;
  const [from, to] = match;
  return isDirectoryEntry(from) ? to.replace(/\/$/, "") + file.slice(from.length - 1) : to;
}

// One entry inside another (`a/` and `a/b.ts`, or `a/` and `a/b/`) leaves "first match
// wins" to decide, and an identity entry carved out of a moved directory is the same
// overlap. Rejecting it keeps every path's fate decided by exactly one entry.
const overlaps = (left, right) => left !== right && isDirectoryEntry(left) && (right.startsWith(left) || right === left.slice(0, -1));

/** The first pair of entries in `paths` where one contains the other, or null. */
function overlappingPair(paths) {
  const pairs = paths.flatMap((left) => paths.filter((right) => overlaps(left, right)).map((right) => [left, right]));
  return pairs[0] ?? null;
}

/**
 * Throws unless every path's fate is decided by exactly one entry: no source or
 * destination used twice or containing another, and directory entries mapped to
 * directories. Carve a subtree out of a moved directory by listing its siblings.
 */
export function validateRenames(renames) {
  const sources = renames.map(([from]) => from);
  const destinations = renames.map(([, to]) => to);
  const duplicated = (values) => values.find((value, index) => values.indexOf(value) !== index);
  if (duplicated(sources) !== undefined) throw new Error(`rename map: "${duplicated(sources)}" is mapped twice`);
  if (duplicated(destinations) !== undefined) throw new Error(`rename map: two entries map to "${duplicated(destinations)}"`);
  const mixed = renames.find(([from, to]) => isDirectoryEntry(from) !== isDirectoryEntry(to));
  if (mixed) throw new Error(`rename map: "${mixed[0]}" and "${mixed[1]}" must both be directories (trailing /) or both files`);
  const nested = overlappingPair(sources) ?? overlappingPair(destinations);
  if (nested) throw new Error(`rename map: "${nested[0]}" contains "${nested[1]}"; list the entries so none contains another`);
}

const REFERENCE_GONE = "(reference gone)";
const REFERENCE_NEW = "(reference exists only after the move)";

const sameList = (left, right) => left.length === right.length && left.every((value, index) => value === right[index]);

// A directory's package.json names its entry in fields the snapshot does not read, so a
// reference resolved through one is not proved by its candidate set. None exists today;
// one arriving fails the comparison rather than passing unchecked.

/**
 * How each reference in `before` fared in `after`. The renamed importer must hold the
 * same references in the same order, and each must have the same set of candidate files,
 * renamed. `changed` (a failure) lists a reference whose candidates differ, one that
 * disappeared, one that appeared (in a new importer or an existing one), and one resolved
 * through a directory's package.json. `resolved` lists references with no candidate before
 * and some after, which a move can legitimately cause and the caller must judge.
 */
export function compareSnapshots(before, after, renames) {
  const afterByImporter = Map.groupBy(after, ({ importer }) => importer);
  const beforeByImporter = Map.groupBy(before, ({ importer }) => importer);
  const beforeCountAt = new Map([...beforeByImporter].map(([importer, references]) => [mapPath(renames, importer), references.length]));
  const outcomes = [...beforeByImporter].flatMap(([importer, references]) => {
    const moved = afterByImporter.get(mapPath(renames, importer)) ?? [];
    return references.map((reference, index) => {
      const expected = reference.candidates.map((candidate) => mapPath(renames, candidate)).sort();
      const counterpart = moved[index];
      const actual = counterpart ? counterpart.candidates : REFERENCE_GONE;
      const throughPackageJson = reference.viaPackageJson === true || counterpart?.viaPackageJson === true;
      // A reference with no candidate has no file to compare, so the path it names must
      // map onto the path its counterpart names; otherwise one unresolved reference could
      // silently become another.
      const unresolvedMoved = expected.length === 0 && counterpart !== undefined && mapPath(renames, reference.named) !== counterpart.named;
      return { importer, specifier: reference.specifier, expected, actual, throughPackageJson, unresolvedMoved };
    });
  });
  const appeared = [...afterByImporter].flatMap(([importer, references]) =>
    references
      .slice(beforeCountAt.get(importer) ?? 0)
      .map(({ specifier, candidates }) => ({ importer, specifier, expected: REFERENCE_NEW, actual: candidates })),
  );
  const differs = ({ expected, actual, throughPackageJson, unresolvedMoved }) =>
    actual === REFERENCE_GONE || throughPackageJson || unresolvedMoved || (expected.length > 0 && !sameList(expected, actual));
  return {
    changed: [...outcomes.filter(differs), ...appeared],
    resolved: outcomes.filter((outcome) => !differs(outcome) && outcome.expected.length === 0 && outcome.actual.length > 0),
  };
}

/** The specifier's new form: relative from `fromDir` to `target`, always starting with `./` or `../`, with a trailing slash kept. */
function relativeSpecifier(fromDir, target, isDirectory) {
  const relative = path.posix.relative(fromDir, target);
  const prefixed = relative === "" ? "." : relative === ".." || relative.startsWith("../") ? relative : `./${relative}`;
  return isDirectory ? `${prefixed}/` : prefixed;
}

/**
 * Where the path a specifier names lands after the renames. A directory rename moves
 * the literal path itself. A file renamed on its own does not match a `.js` or
 * extensionless literal, so the files it could load are followed instead; they must
 * all land in one directory under their old names, or the rewrite cannot keep the
 * specifier's form and throws.
 */
function relocatedPath(renames, originalTracked, importer, specifier) {
  const { named } = namedPath(importer, specifier);
  const mapped = mapPath(renames, named);
  if (mapped !== named) return mapped;
  const moves = candidateTargets(originalTracked, importer, specifier).filter((candidate) => mapPath(renames, candidate) !== candidate);
  if (moves.length === 0) return named;
  const destinations = new Set(moves.map((candidate) => path.posix.dirname(mapPath(renames, candidate))));
  const renamedOnly = moves.some((candidate) => path.posix.basename(mapPath(renames, candidate)) !== path.posix.basename(candidate));
  if (destinations.size !== 1 || renamedOnly) throw new Error(`cannot rewrite "${specifier}" in ${importer}: its files move apart or change name`);
  return path.posix.join([...destinations][0], path.posix.basename(named));
}

/**
 * The specifier that keeps a reference naming the same files after the renames.
 * `importer` is its location BEFORE the move; `originalTracked` is the tracked file set
 * before the move. The path the specifier literally names is relocated, not the file it
 * resolves to, so whatever resolution applied before applies to the same files after.
 */
export function rewriteSpecifier(renames, originalTracked, importer, specifier) {
  const target = relocatedPath(renames, originalTracked, importer, specifier);
  const fromDir = path.posix.dirname(mapPath(renames, importer));
  if (target === namedPath(importer, specifier).named && fromDir === path.posix.dirname(importer)) return specifier;
  const { query } = splitQuery(specifier);
  const rewritten = relativeSpecifier(fromDir, target, namedPath(importer, specifier).isDirectory);
  return rewritten + query;
}

/** `text` of the file that was at `oldFile` before the move, with each relative specifier rewritten for its new place. */
export function rewriteText(renames, originalTracked, oldFile, text) {
  return relativeReferences(oldFile, text)
    .reverse()
    .reduce((result, { specifier, start, end }) => {
      const rewritten = rewriteSpecifier(renames, originalTracked, oldFile, specifier);
      return rewritten === specifier ? result : result.slice(0, start) + rewritten + result.slice(end);
    }, text);
}

/** The repo-relative path each current file had before the renames (the inverse map). */
function originalPath(renames, file) {
  return mapPath(
    renames.map(([from, to]) => [to, from]),
    file,
  );
}

/**
 * Rewrite every tracked code file in place for the renames already applied on disk, and
 * return the files changed. Throws when the map is ambiguous or does not invert cleanly:
 * a file whose original path does not map back to where it is now.
 */
export function rewriteTree(root, renames) {
  validateRenames(renames);
  const files = trackedFiles(root);
  const unrecoverable = files.find((file) => mapPath(renames, originalPath(renames, file)) !== file);
  if (unrecoverable !== undefined) throw new Error(`rename map does not invert for ${unrecoverable}`);
  const originalTracked = new Set(files.map((file) => originalPath(renames, file)));
  // Every file is rewritten in memory first, so a specifier that cannot be rewritten
  // throws before anything on disk has changed.
  const rewrites = files.filter(isCode).flatMap((file) => {
    const absolute = path.join(root, file);
    const text = readFileSync(absolute, "utf8");
    const rewritten = rewriteText(renames, originalTracked, originalPath(renames, file), text);
    return rewritten === text ? [] : [{ file, absolute, rewritten }];
  });
  rewrites.forEach(({ absolute, rewritten }) => writeFileSync(absolute, rewritten));
  return rewrites.map(({ file }) => file);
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
    const summary = changed.length === 0 ? "OK — every reference can load the same files under the renames" : `${changed.length} reference(s) changed`;
    console.log(`[import-graph] ${summary}`);
    return changed.length === 0 ? 0 : 1;
  }
  console.error("usage: importGraph.mjs snapshot | rewrite <renames.json> | compare <before.json> <after.json> <renames.json>");
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
