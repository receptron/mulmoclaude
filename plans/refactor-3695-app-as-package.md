# refactor: make the app an ordinary workspace package (#3695)

## Why

The app (`server/`, `src/`) sits at the repo root, whose `package.json` is the private monorepo root (Yarn
Classic requires a root with `workspaces` to be `private`). The npm launcher therefore copies the app in at pack
time, and a layer of compensations grew around that copy: a hand-copied dependency list, the checks that watch it,
root ↔ launcher version lockstep, `EXTERNAL_SOURCE_ROOTS` in `audit:releases`, and compile-in-the-copy. The ordinary
monorepo shape removes the cause: the root only orchestrates, and the app is the `packages/mulmoclaude` package.

## Target layout

```text
packages/mulmoclaude/
  bin/              (unchanged)
  server/  src/     (moved from the root)
  test/             (the app's unit tests, moved from test/)
  dist/             packed build output: dist/client, dist/server, dist/src (gitignored)
<root>/
  index.html  vite.config.ts  tsconfig.json  tsconfig.node.json   (stay; see stage 1)
  scripts/  e2e/  e2e-live/  docs/  packages/(others)
  test/             only the repo-tooling tests: test/scripts, test/e2e-live, test/test_devBuildIfNeeded.ts
```

`server/` and `src/` keep their relative position to each other, so imports between them do not change. The packed
server compiles into `dist/server` and `dist/src`, which puts the client at `dist/client` = `../client` from the
server, as it is in the package today.

## Inventory (from stage 0's scan; regenerate with the script in the stage 0 PR, not from this list)

- **Root config:** `vite.config.ts`, `eslint.config.mjs`, `package.json` scripts, `knip.json`, `index.html`,
  `.gitleaksignore`, `.gitignore`, `.prettierignore`, `tsconfig*.json`, `repo.json`, `build-config/eslint.packages.mjs`.
- **CI:** every workflow that names `server/`, `src/` or `test/`. `docker_sandbox_windows.yaml` has the most.
- **Code outside the moving trees that imports into them by relative path:** `e2e/tests`, `e2e/fixtures`,
  `e2e-live/tests`, `e2e-live/fixtures`, `e2e-live/lib`, both playwright configs, `scripts/lib` and several
  `scripts/*.ts`, `batch/i18n-dump.ts`.
- **No `packages/*` workspace imports the root `server/`, `src/` or `test/`.** The dependency direction already
  holds, so the move touches no shared package.
- **`test/` splits by what it imports.** `test/scripts`, `test/e2e-live` and `test/test_devBuildIfNeeded.ts` test
  repo tooling and stay at the root. Everything else tests the app and moves. `test/plugins` also imports
  `packages/*`; those specifiers need rewriting.
- **Run-time assumptions the move breaks:**
  - `server/agent/config.ts` assumes `packageRoot === projectRoot === <repo>` in dev. It mounts `packages/` and
    `node_modules` into the Docker sandbox from those roots. After the move, `packageRoot` is
    `packages/mulmoclaude` while `node_modules` and `packages/` stay at the repo root.
  - `server/index.ts` finds the client at `MULMOCLAUDE_CLIENT_DIR` or `../client`. The dev scripts point the
    variable at `<repo>/dist/client`.
- **Prose:** docs, skills, `CLAUDE.md`, READMEs. Most of the hits are prose and are left to stage 3.

## Stages

Each stage is its own PR. It is merged only when CI, the tarball smoke and a Docker-sandbox run are green, and each
can be reverted alone.

### Stage 0: preparation (no move; behaviour unchanged)

1. **A relative-import resolution snapshot** (`scripts/mulmoclaude/importGraph.mjs`: `snapshot`, `rewrite`, `compare`).
   It lists every relative specifier in every tracked code file, with every file that specifier could load. That
   set covers the name as written, the TS source behind a `.js` name, each extension an extensionless name may
   get, and a directory's `package.json` or index. Recording the whole set, rather than the one file a given
   resolver picks first, keeps the check independent of tsx's and Vite's resolution order. Resolution uses the
   git-tracked file list, not the disk: build output left in a checkout, such as the launcher's packed copy of
   `server/`, would otherwise change the answer.
   - `rewrite` is the codemod. It moves the path a specifier literally names, keeping the last segment, a trailing
     slash and the whole query as written. It follows a file renamed on its own through its candidates, and throws
     rather than guess when they move apart or change name. It writes nothing unless every file rewrites cleanly.
   - The rename map must decide each path by exactly one entry: no source or destination used twice or containing
     another. A subtree that stays behind (`test/scripts/`) is expressed by listing the moving siblings one by one,
     not by an identity entry inside a moved directory. `rewrite` also refuses a map that does not invert for the
     files on disk.
   - `.vue` files are read through Vue's own SFC parser, so a `<script>` inside a comment is not taken for code.
     A block that loads its content from `src` throws, since the tool neither reads nor rewrites it; the tree has none.
   - A reference with no candidate is compared by the path it names, mapped through the renames, so one unresolved
     reference cannot silently become another.
   - `compare` fails on any reference whose candidate set changes under the rename map, one that disappears, and
     one that appears, in a new importer or an existing one. It also fails on a reference resolved through a
     directory's `package.json`, whose entry fields it does not read; the tree has none today. It reports
     separately a reference that only now resolves.
   - **Dry run on the real tree** (a throwaway worktree, the rename map of stage 1):
     - It reported no changed reference.
     - The moved files were pure renames, apart from the rewritten specifiers.
     - The only notes were the launcher's `bin/` imports of `../server/...`. Today they resolve only inside the
       packed copy; after the move they resolve in the repo. That is intended.
   - **Not covered:** paths written as plain strings in configs, CI and scripts. These are not imports; item 2 and
     the stage 1 list handle them.
2. ~~One place that knows where the app lives.~~ Dropped: most of the paths sit in JSON and YAML configs and CI,
   which cannot read a JS constant, so stage 1 rewrites them directly.
3. **Separate the workspace root from the package root in `server/agent/config.ts`.** Today one value stands for
   both. Make the code ask for each explicitly: `node_modules` and `packages/` come from the workspace root, the
   app files from the package root. This is behaviour-preserving in today's layout, where the two are equal, and it
   is pinned by tests for both layouts. After it, the move changes no logic in the sandbox mounts.
4. ~~Record the baseline file list of the packed tarball.~~ Taken inside the stage 1 PR instead, from the `main`
   it branches from, so the baseline cannot go stale between PRs.
5. **Separate the code root from the package root.** Stage 1 compiles the packed server into the package's `dist/`,
   so the directory holding the running `server/` and `src/` stops being the one holding `package.json` and the
   nested `node_modules`. `server/agent/config.ts` mounts `server/` and `src/` from the code root and finds the
   package root as the nearest `package.json` above it; `server/system/appVersion.ts` reads the nearest
   `package.json` above itself. Behaviour-preserving in today's layouts, where the two roots are the same
   directory, and pinned by a test of the `dist/` layout.

### Stage 1: the move (one PR: renames plus mechanical path rewrites)

- `git mv` the target layout above. Run the codemod from stage 0.1, and rewrite the paths written as strings in
  configs, scripts, CI and tests.
- Vite's root, `index.html`, `vite.config.ts` and the root tsconfigs stay at the repo root. Tailwind v4's Vite plugin
  scans for class names from Vite's root, and that scan is what finds the plugin packages' classes; rooting Vite in
  the app would drop them. The dev URLs become `/packages/mulmoclaude/src/...` instead.
- `prepare-dist` builds into the package's `dist/`. It copies `server/` and `src/` to `dist/server` and `dist/src`
  and compiles them there, because compiling where they sit would write `.js` beside the sources and shadow them
  under tsx. The client goes to `dist/client`. The launcher starts `dist/server/index.js`, and `files` ships `bin/`
  and `dist/`.
- `audit:releases` counts the launcher's `server/` as a build input, since `files` names only the output.
- Kept as it is: the server writes its logs to `server/system/logs` under its working directory. In dev that is still
  the repo root. Moving the logs changes run-time behaviour and belongs in its own change.
- The bug-report FAQ in `@mulmoclaude/core`'s assets names source paths, so its paths change here. The change
  reaches npm users with core's next release.
- The root `package.json` keeps `yarn dev`, `yarn test`, `yarn build` and the rest, delegating to the new location,
  so a clone-and-run workflow does not change.
- **Proof:**
  - `git diff -M` shows the moved files as pure renames, apart from the codemod's specifier rewrites.
  - The resolution snapshot is identical under the rename map.
  - The packed file list matches the stage 0 baseline, apart from the `dist/` prefix.
  - The full suite, the tarball smoke, a Docker-sandbox MCP tool call and `yarn dev` all pass.
- Merge it when no other PR is open, and keep the window short.

### Stage 2: one dependency list

- The app's `packages/mulmoclaude/package.json` is the one list. Its `dependencies` are what npm users install; the
  client-only packages Vite bundles move there as `devDependencies`. The root's `dependencies` empty out: it keeps only
  tooling, plus the few packages root tooling imports directly (`dotenv` for e2e-live, `vue` for the Vite config and
  the import-graph tool).
- `@google/genai` stays in the root's `devDependencies` too, as a hoisting pin. The app wants 3.x while `mulmocast`
  wants 2.x; without a root entry Yarn hoists 2.x and nests the app's copy under `packages/mulmoclaude/node_modules`,
  which the dev Docker sandbox does not mount. `check:launcher-sync`'s root ↔ app range check keeps the pin in step.
- Removed because nothing uses them: `@gui-chat-plugin/browse`, `@gui-chat-plugin/camera`,
  `@mulmochat-plugin/ui-image`, `cors` (from the app's runtime list too), `codemirror`, and the `@types` packages for
  libraries that ship their own types. `@codemirror/commands`, which the JSON editor imported but nobody declared,
  becomes a declared dependency.
- The root has no `version`: the app's version is the launcher's, which `/publish-mulmoclaude` bumps and
  `/release-app` reads.
- **Proof:** the lockfile only loses the removed packages' entries (no entry added, no version changed), and the
  installed tree is the same set of packages at the same paths and versions, minus those.

### Stage 3: cleanup

- Docs, skills, `CLAUDE.md` and READMEs name the app's paths under `packages/mulmoclaude/`. The rewrite is
  mechanical for concrete path references (a token that is no longer a tracked root path but is one under the
  app), and by hand for the prose that described copying the app in at pack time. Left alone: `plans/` (records of
  their own time), changelogs, and `@mulmoclaude/core`'s `assets/helps`, which ship to users and change with core's
  next release.
- `EXTERNAL_SOURCE_ROOTS` stays. The app's code is now inside the launcher's directory, but the tarball is still
  built from repo-root files too: the sandbox build context, the scripts that compile and bundle the server, and
  the client build's inputs (#3716).

## Not changed

- What npm users run (`npx mulmoclaude`, workspace, `~/.mulmoclaude`).
- `@mulmoclaude/*` packages, `mulmoterminal`, `MulmoChat`.

## Settled questions

- `e2e/` and `e2e-live/` stay at the root. The codemod rewrote their imports.
- The Docker image's in-container layout (`/app/server`, `/app/src`) is kept; the mounts come from the new host paths.
