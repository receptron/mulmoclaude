# refactor: ship the server as JS and start it with plain node (#3694)

## Why

The `mulmoclaude` launcher copies `server/` and `src/` into the package as TypeScript and starts
`server/index.ts` through `tsx`, so every npm user transpiles the server on every start. Nothing at
that stage needs TypeScript.

## Approach: compile in place, inside the packaged copy only

`prepare-dist.js` (the launcher's `prepack`) already copies `server/` and `src/` into
`packages/mulmoclaude/`. After copying, it transpiles every `.ts` there to a `.js` beside it and deletes
the `.ts`.

- **Imports need no rewriting.** Every relative import in the server already names the `.js` file.
- **Module-relative paths keep working.** Prompts, `package.json`, `server/build/*.mjs` and the launcher
  helpers are located from `import.meta.url`; compiling to the same place leaves every one where it was.
  An `outDir` would break each of them.
- **Per-file transpiling is enough.** `tsc -p server/tsconfig.json --isolatedModules` reports nothing,
  so no file depends on type information from another. `isolatedModules` is turned on in
  `server/tsconfig.json` to keep it that way.

The repository itself is unchanged: `yarn dev`, tests and the e2e fixtures still run the `.ts` through `tsx`.

## Changes

- `scripts/mulmoclaude/compileServer.mjs` (+ `.d.mts`):
  - transpile the copied tree with esbuild, no bundling, then delete the `.ts`;
  - walk the relative imports (static, re-export and `import()`) from the entry points and report any
    that do not resolve to a file. `prepare-dist.js` fails the pack on any.
- `packages/mulmoclaude/bin/prepare-dist.js`: run the above after copying; also rebuild the MCP broker
  bundle on every pack, because its source fallback (`tsx` + `mcp-server.ts`) no longer exists in the package.
- `packages/mulmoclaude/bin/mulmoclaude.js`: start `server/index.js` and `clientTokenCli.js` with
  `node`; drop the `tsx` lookup.
- `server/tsconfig.json`: `isolatedModules: true`.
- The esbuild target is derived from the launcher's `engines.node`, so the two cannot drift.
- `scripts/packages/audit-releases.mjs`: the launcher's audited roots include the compiler and the two bundle builders,
  because they now produce what npm users run.
- `server/utils/exit-codes.mjs` `exitCodeOf`: a signal death of the server or the token CLI exits the launcher with
  128 + the signal number, as `tsx` did.
- Docs: the launcher README, the plugin template in `docs/developer.md`, and `docs/plugin-runtime.md` (a runtime
  plugin's `dist/index.js` must load under plain node).
- `src/`: the files the server reaches gain `.js` on their extensionless relative imports. tsx and
  Vite guess the extension; plain node does not, and the import check caught every one on the first pack.
  Files the server does not reach keep the extensionless habit.
- `test/scripts/mulmoclaude/test_compileServer.ts`: transpile and import-walk over a temp tree, both
  directions; and walk the real sources from the server entry points, failing on an extensionless relative
  import, so a new one fails in `yarn test` rather than at pack time.

## Not changed

- `tsx` stays a launcher dependency: the broker's fallback and the container command still name it. Removing
  it is a follow-up.
- `src/**/*.vue` still ships.
- `@mulmoclaude/*` packages, `mulmoterminal`, `MulmoChat`.

## Verify

- `node scripts/mulmoclaude/tarball.mjs`: pack, clean install, boot with node, HTTP 200.
- The packed tarball holds no `.ts` under `server/` (besides `.d.ts`/`.d.mts`) and does hold
  `server/build/mcp-server.mjs` and `server/build/dispatcher.mjs`.
- `mulmoclaude token list` from the installed tarball.
- Docker sandbox on: an MCP tool call succeeds from the installed tarball.
