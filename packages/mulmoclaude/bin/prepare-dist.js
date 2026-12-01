#!/usr/bin/env node

// Copies server source + client build + shared config into this
// package so `npm publish` includes everything needed to run.
//
// ── Local test flow (before publishing) ───────────────────────
// From the repo root:
//
//   yarn build                                       # 1. Vite build → dist/client/
//   yarn install                                     # 2. brings in esbuild (compiles the server)
//   node packages/mulmoclaude/bin/prepare-dist.js    # 3. copy into this pkg
//   node packages/mulmoclaude/bin/mulmoclaude.js --no-open --port 3099
//
// Expected: the launcher prints `[server] listening port=3099`.
// Sanity-check from another shell:
//
//   curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3099/
//     → 200  (index.html served with bearer token substituted)
//   curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3099/api/config
//     → 401  (protected API, expected without token)
//
// Stop: Ctrl+C, or `kill "$(lsof -ti:3099)"`.
//
// To test the exact published artifact end-to-end:
//
//   cd packages/mulmoclaude && npm pack        # → mulmoclaude-<ver>.tgz
//   mkdir /tmp/mc-test && cd /tmp/mc-test
//   npm init -y && npm install /abs/path/to/mulmoclaude-<ver>.tgz
//   ./node_modules/.bin/mulmoclaude --no-open --port 3099
//
// ── Publish ───────────────────────────────────────────────────
//   cd packages/mulmoclaude && npm publish --access public

import { execFileSync } from "child_process";
import { copyFileSync, cpSync, existsSync, rmSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { compileInPlace, findUnresolvedImports } from "../../../scripts/mulmoclaude/compileServer.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkgDir = join(__dirname, "..");
const rootDir = join(pkgDir, "..", "..");

// server/build/dispatcher.mjs is git-ignored, and the server only warns when it is
// missing, so rebuild it here: an existence check would pack one built from older
// source. Throws (and stops the pack) when the workspace packages it inlines are unbuilt.
execFileSync(process.execPath, [join(rootDir, "scripts", "build-hooks.mjs")], { cwd: rootDir, stdio: "inherit" });
// Same for the MCP broker bundle: the packaged server is compiled below, so the
// broker's source fallback (tsx + mcp-server.ts) does not exist in the package.
execFileSync(process.execPath, [join(rootDir, "scripts", "build-mcp-broker.mjs")], { cwd: rootDir, stdio: "inherit" });

// ── Clean ───────────────────────────────────────────────────

// Include `dist` so leftovers from the older pre-built-JS layout are
// wiped on re-run. Stale sandbox files are removed too so a renamed
// or deleted source file doesn't ride along into the tarball.
for (const dir of ["dist", "client", "server", "src"]) {
  const target = join(pkgDir, dir);
  if (existsSync(target)) rmSync(target, { recursive: true });
}
for (const file of ["Dockerfile.sandbox", "sandbox-entrypoint.sh"]) {
  const target = join(pkgDir, file);
  if (existsSync(target)) rmSync(target);
}

// ── Client dist (Vite build output) ─────────────────────────
// Copied to `client/` (not `dist/client/`) so the server's
// `path.join(__dirname, "../client")` resolves correctly when
// node runs the compiled `server/index.js` from this package.

const clientDist = join(rootDir, "dist", "client");
if (!existsSync(clientDist)) {
  console.error("dist/client/ not found. Run `yarn build` first.");
  process.exit(1);
}
cpSync(clientDist, join(pkgDir, "client"), { recursive: true });
console.log("✓ client");

// ── Server source (compiled to JS below) ────────────────────

cpSync(join(rootDir, "server"), join(pkgDir, "server"), {
  recursive: true,
  filter: (src) => {
    if (src.includes("node_modules")) return false;
    if (src.endsWith(".map")) return false;
    if (src.endsWith(".log")) return false;
    // Skip dev-only files: local logs dir, tsconfig used by repo's
    // own `tsc -p server/tsconfig.json` (end users don't compile).
    const tail = src.split("/").slice(-2).join("/");
    if (tail === "server/logs" || src.endsWith("/server/logs")) return false;
    if (src.endsWith("/tsconfig.json")) return false;
    return true;
  },
});
console.log("✓ server source");

// ── Shared src/ (server imports from src/config, src/types,
//    src/plugins, src/utils). Copy the whole tree — Vue files are
//    ignored at runtime since the server never imports them.

cpSync(join(rootDir, "src"), join(pkgDir, "src"), {
  recursive: true,
  filter: (src) => !src.endsWith(".map"),
});
console.log("✓ shared src/");

// ── Compile to JS ─────────────────────────────────────────
// npm users start the server with plain node. In place, so every
// import.meta.url-relative path and `.js` import resolves as before.

const compiledCount = await compileInPlace(pkgDir, ["server", "src"]);
const unresolved = findUnresolvedImports(pkgDir, [
  join(pkgDir, "bin", "mulmoclaude.js"),
  join(pkgDir, "server", "index.js"),
  join(pkgDir, "server", "api", "auth", "clientTokenCli.js"),
]);
if (unresolved.length > 0) {
  unresolved.forEach(({ importer, specifier }) => console.error(`unresolved import ${specifier} in ${importer}`));
  process.exit(1);
}
console.log(`✓ compiled ${compiledCount} TypeScript files to JS`);

// ── Sandbox build context ───────────────────────────────────
// `server/system/docker.ts` builds the sandbox image via `docker build
// -f Dockerfile.sandbox .` with cwd = pkgDir. The Dockerfile in turn
// `COPY`s `sandbox-entrypoint.sh`, so both files must sit at pkgDir
// or sandbox mode silently falls back to unrestricted execution.

for (const file of ["Dockerfile.sandbox", "sandbox-entrypoint.sh"]) {
  copyFileSync(join(rootDir, file), join(pkgDir, file));
}
console.log("✓ sandbox build context");

console.log("\nReady to publish. Run:");
console.log("  cd packages/mulmoclaude && npm publish --access public");
