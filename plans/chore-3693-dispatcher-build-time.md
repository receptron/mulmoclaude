# chore: build `server/build/dispatcher.mjs` instead of committing it (#3693)

## Why

The bundle inlines `@mulmoclaude/core` / `common` / `markdown-utils`, and esbuild records each inlined file's
path as a comment. Core's output file names carry a content hash, so every rebuild of core shifts those comments
and CI's `git diff --exit-code` gate on the committed bundle fails, even when the hook's behaviour is unchanged
(#1751, #3667 → #3668 / #3670).

`server/build/mcp-server.mjs` already lives this way: ignored by git, built by `yarn build` and by every
`yarn dev` start, and shipped inside the launcher tarball because `prepare-dist.js` copies `server/` whole.
Unlike the broker, the dispatcher has no source fallback, so every path that starts the server or packs the
launcher builds it rather than trusting what is on disk.

## Changes

- `.gitignore`: ignore `/server/build/dispatcher.mjs`; `git rm --cached` the tracked copy.
- `.github/workflows/pull_request.yaml`, `lint_test_windows.yaml`: drop the "Verify built hook bundles are
  up-to-date" step. Its other path (`server/workspace/wiki-history/hook/snapshot.mjs`) no longer exists.
- `package.json`: `dev:server`, `server` and `server:debug` run `yarn build:hooks` first, so a fresh clone
  provisions the hook. Every `yarn dev` variant starts the server through one of them.
- `e2e-live/fixtures/isolated-dev-server.ts`: rebuild the bundle before every spawn; it starts `tsx server/index.ts`
  directly.
- `packages/mulmoclaude/bin/prepare-dist.js`: rebuild the bundle on every pack. `provision.ts` only warns and
  skips when it cannot read the bundle, and an existence check would accept one built from older source, so a
  direct `npm pack` / `npm publish` could otherwise ship no hook or a stale one.
- `test/workspace/hooks/test_provision.ts`: fail with "run `yarn build:hooks`" when the bundle is absent,
  instead of an unrelated assertion.
- Comments that say the bundle is committed (`dispatcher.ts`, `build-hooks.mjs`, `.gitignore`) and the
  `docs/build-orchestration.md` section that tells contributors to regenerate and commit it.

## Not changed

- Where the bundle lives, what it contains, and how `provision.ts` reads and copies it into
  `<workspace>/.claude/hooks/`. npm users and existing workspaces see no difference.
- `mulmoterminal` and `MulmoChat` depend only on `@mulmoclaude/*` packages, which this does not touch.

## Verify

- `yarn build` produces the bundle; `git status` stays clean afterwards.
- `yarn test` on `test_provision.ts` passes with the bundle and fails with the new message without it.
- `node packages/mulmoclaude/bin/prepare-dist.js` rebuilds the bundle from current source; the tarball smoke
  (`node scripts/mulmoclaude/tarball.mjs`) boots and the packed tarball contains `server/build/dispatcher.mjs`.
