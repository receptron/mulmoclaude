#!/usr/bin/env node
// Which publishable workspaces differ from what npm actually serves?
//
// A version equal to npm's latest does NOT mean the source matches the published
// tarball — only the release tag answers that, which is why a missing tag is itself
// reported rather than treated as "clean". This exists because the ReDoS fix in
// @mulmoclaude/markdown-utils sat unpublished for days with nothing saying so.
//
// Usage: node scripts/packages/audit-releases.mjs [--code-only]
//   --code-only  show only workspaces that need a decision
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WORKSPACE_ROOTS = ["packages", "packages/bridges", "packages/plugins", "packages/services"];
const COMMAND_TIMEOUT_MS = 60_000;

// package.json keys that change what npm serves. `devDependencies` and `scripts` do
// not: they describe how the package is built here, not what a consumer receives.
const RELEASE_MANIFEST_KEYS = [
  "version",
  "dependencies",
  "peerDependencies",
  "optionalDependencies",
  "exports",
  "files",
  "main",
  "module",
  "types",
  "typings",
  "bin",
  "engines",
  "sideEffects",
  "publishConfig",
];

// `dist/` is the thing npm ships and is gitignored, so drift has to be judged from what
// FEEDS it: `src/` (compiled) and `bin/` (copied). Everything else is taken from the
// package's own `files` declaration rather than assumed — a package that ships `assets/`
// or anything else says so there. README is included by npm whether or not `files`
// lists it, so an edit there changes the published artifact too.
const BUILD_INPUT_DIRS = ["src", "bin"];
// Further in-package directories a build reads, per package. The launcher compiles
// its `server/` into `dist/server`, so `files` names only the output.
const PACKAGE_BUILD_INPUT_DIRS = { mulmoclaude: ["server"] };
const buildInputDirs = (pkg) => [...BUILD_INPUT_DIRS, ...(PACKAGE_BUILD_INPUT_DIRS[pkg.name] ?? [])];
/** A `files` entry reduced to the directory it ships from: `./dist/**` → `dist`.
 *  Scanned rather than matched with `/\/?\*+.*$/`, whose unanchored `.*` costs
 *  O(n²) on a long entry. */
const shippedRoot = (entry) => {
  const bare = entry.startsWith("./") ? entry.slice(2) : entry;
  const star = bare.indexOf("*");
  const cut = star === -1 ? bare : bare.slice(0, star > 0 && bare[star - 1] === "/" ? star - 1 : star);
  return cut.endsWith("/") ? cut.slice(0, -1) : cut;
};

export const shippedRoots = (pkg) => (Array.isArray(pkg.files) ? pkg.files : []).map(shippedRoot).filter(Boolean);

// Sources that feed a package's tarball from OUTSIDE its own directory, as
// repo-root-relative paths. Declared per package rather than inferred: a diff
// scoped to `pkg.dir` is right for every workspace but one.
//
// `mulmoclaude` is that one. `prepack` (`bin/prepare-dist.js`) builds its
// tarball from repo-root files too: the sandbox build context and the scripts
// that compile and bundle the server. Scoping the diff to `pkg.dir` alone once
// reported the launcher clean while a change only it could ship sat unshipped
// (#2827). The root `package.json` is deliberately absent: it is not part of
// the tarball.
export const EXTERNAL_SOURCE_ROOTS = {
  mulmoclaude: [
    "Dockerfile.sandbox",
    "sandbox-entrypoint.sh",
    "scripts/mulmoclaude/compileServer.mjs",
    "scripts/build-hooks.mjs",
    "scripts/build-mcp-broker.mjs",
    // The client bundle in dist/client: Vite builds it from these.
    "index.html",
    "vite.config.ts",
    "scripts/lib",
  ],
};

export const externalSourceRoots = (pkg) => EXTERNAL_SOURCE_ROOTS[pkg.name] ?? [];

/** What `git diff` must cover to see everything this package ships. */
export const diffPathspec = (pkg) => [pkg.dir, ...externalSourceRoots(pkg)];

const isUnder = (root, target) => target === root || target.startsWith(`${root}/`);

export const isReleasePath = (pkg, file) => {
  // Outside the package dir, only a declared external root ships. Matching
  // against `files` here instead would let any root-level path whose first
  // segment happens to collide with a `files` entry read as shipped.
  if (!file.startsWith(`${pkg.dir}/`)) return externalSourceRoots(pkg).some((root) => isUnder(root, file));
  const relative = file.slice(pkg.dir.length + 1);
  if (path.basename(relative).toLowerCase().startsWith("readme")) return true;
  return buildInputDirs(pkg).some((root) => isUnder(root, relative)) || shippedRoots(pkg).some((root) => isUnder(root, relative));
};

// Distinguishes "the command said nothing" from "the command failed". Conflating them
// is how a registry blip would have been reported as `unpublished`, and a failed
// `git diff` as `clean` — an audit that answers "nothing to do" when it means "I could
// not tell" is worse than no audit (CodeRabbit, #2644).
const run = (file, args) => {
  try {
    return { ok: true, out: execFileSync(file, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: COMMAND_TIMEOUT_MS }).trim() };
  } catch (error) {
    const stderr = typeof error?.stderr === "string" ? error.stderr : "";
    // The last line of npm's stderr is the path to its debug log, which says nothing;
    // the line naming the code is the one worth showing.
    const meaningful = stderr.split("\n").find((line) => /error/i.test(line) && !line.includes("_logs/"));
    return { ok: false, out: "", error: (meaningful || error?.message || "command failed").trim(), raw: stderr };
  }
};

const readManifest = (dir) => {
  const manifest = path.join(dir, "package.json");
  return existsSync(manifest) ? { dir, ...JSON.parse(readFileSync(manifest, "utf8")) } : null;
};

const findWorkspaces = () =>
  WORKSPACE_ROOTS.filter((root) => existsSync(root))
    .flatMap((root) => readdirSync(root).map((entry) => readManifest(path.join(root, entry))))
    .filter((pkg) => pkg && !pkg.private && pkg.name)
    .sort((left, right) => left.name.localeCompare(right.name));

// A manifest diff only matters when a key a consumer sees actually moved.
const manifestChangedKeys = (pkg, tag) => {
  const published = run("git", ["show", `${tag}:${pkg.dir}/package.json`]);
  if (!published.ok) return { unknown: true, keys: [] };
  const before = JSON.parse(published.out);
  const current = JSON.parse(readFileSync(path.join(pkg.dir, "package.json"), "utf8"));
  const keys = RELEASE_MANIFEST_KEYS.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(current[key]));
  return { unknown: false, keys };
};

const classify = (pkg, latest, tags) => {
  const tag = `${pkg.name}@${latest.out}`;
  if (!latest.ok) return { state: "error", detail: `npm lookup failed: ${latest.error}` };
  if (!latest.out) return { state: "unpublished", detail: "not on npm" };
  if (!tags.has(tag)) return { state: "untagged", detail: `no ${tag} tag — drift cannot be measured` };

  const diff = run("git", ["diff", "--name-only", tag, "HEAD", "--", ...diffPathspec(pkg)]);
  if (!diff.ok) return { state: "error", detail: `git diff failed: ${diff.error}` };
  const changed = diff.out.split("\n").filter(Boolean);
  if (changed.length === 0) return { state: "clean", detail: "" };

  const source = changed.filter((file) => file !== `${pkg.dir}/package.json` && isReleasePath(pkg, file));
  if (source.length > 0) return { state: "code drift", detail: `${source.length} shipped file(s): ${source[0]}${source.length > 1 ? " …" : ""}` };

  if (changed.includes(`${pkg.dir}/package.json`)) {
    const { unknown, keys } = manifestChangedKeys(pkg, tag);
    if (unknown) return { state: "error", detail: "could not read the published package.json from the tag" };
    if (keys.length > 0) return { state: "manifest drift", detail: `published fields changed: ${keys.join(", ")}` };
  }
  return { state: "clean", detail: `${changed.length} file(s) changed, none of which feed the tarball` };
};

const NEEDS_DECISION = new Set(["code drift", "manifest drift", "untagged", "unpublished", "error"]);

const auditWorkspace = (pkg, tags) => {
  const latest = run("npm", ["view", pkg.name, "version", "--registry", "https://registry.npmjs.org/"]);
  // `npm view` exits non-zero for a package that was never published; that is an
  // answer, not a failure, so it is mapped back before classification.
  const resolved = !latest.ok && /E?404|not found/i.test(`${latest.error ?? ""}${latest.raw ?? ""}`) ? { ok: true, out: "" } : latest;
  return { name: pkg.name, local: pkg.version ?? "?", latest: resolved.out || "\u2014", ...classify(pkg, resolved, tags) };
};

const printTable = (rows) => {
  if (rows.length === 0) return;
  const width = Math.max(...rows.map((row) => row.name.length), 8);
  console.log(`${"package".padEnd(width)}  ${"local".padEnd(8)} ${"npm".padEnd(8)} ${"state".padEnd(15)} detail`);
  console.log("-".repeat(width + 46));
  for (const row of rows) {
    const bump = row.local !== row.latest && row.latest !== "\u2014" ? " <== version ahead of npm" : "";
    console.log(`${row.name.padEnd(width)}  ${row.local.padEnd(8)} ${row.latest.padEnd(8)} ${row.state.padEnd(15)} ${row.detail}${bump}`);
  }
};

export function main(argv = process.argv) {
  const tagList = run("git", ["tag", "--list"]);
  if (!tagList.ok) {
    // Without the tag list every published package would read as `untagged`, which is a
    // fabricated finding rather than a missing one (Codex, #2644).
    console.error(`audit aborted: could not read git tags \u2014 ${tagList.error}`);
    return 1;
  }
  const tags = new Set(tagList.out.split("\n"));
  const rows = findWorkspaces().map((pkg) => auditWorkspace(pkg, tags));
  const attention = rows.filter((row) => NEEDS_DECISION.has(row.state));

  printTable(argv.includes("--code-only") ? attention : rows);
  console.log(`\n${rows.length} publishable workspaces \u00b7 ${attention.length} need a decision`);

  if (attention.some((row) => row.state === "error")) {
    console.error("audit incomplete: at least one workspace could not be checked");
    return 1;
  }
  return 0;
}

// Only run the CLI when this file is invoked directly, so tests can import the
// helpers without triggering a full npm+git sweep.
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  process.exitCode = main();
}
