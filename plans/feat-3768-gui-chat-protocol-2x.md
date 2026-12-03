# feat: move the plugin scaffold and every plugin to gui-chat-protocol ^2.3.0 (#3768)

## Goal

Every declaration of `gui-chat-protocol` in the repo, including the `create-mulmoclaude-plugin`
scaffold, reads the npm latest (`^2.3.0`), and the repo's CLAUDE.md says to bump them together.

## Changes

- `packages/create-mulmoclaude-plugin/src/template.ts`
  - `PACKAGE_JSON`: peer + dev `^1.2.0` → `^2.3.0`
  - `VIEW_VUE`: `dispatch<CounterResult>(…)` → `dispatch(…, readCounterResult)`, with
    `Counter` / `CounterResult` as Zod schemas (2.0.0 removed the type argument; dispatch
    returns `unknown` and takes a reader)
  - generated README: "v1.2 runtime API" → "v2", and how to pass a reader to `dispatch`
- `test/test_toolchain_sync.ts`: drop the `NOT_SYNCED` exclusion, so `gui-chat-protocol` is
  now pinned to `bookmarks-plugin` like the rest of the toolchain
- `debug` / `email` / `bookmarks` / `edgar` / `recipe-book` plugins: `^2.1.0` → `^2.3.0`
  (peer + dev). The lock already resolves 2.3.0, so only the lock's range key changes
- CLAUDE.md: "Bumping `gui-chat-protocol` — bump every declaration at once"

## Verification

- `yarn test` in `packages/create-mulmoclaude-plugin`
- scaffold a plugin with the built CLI, then `yarn install && yarn typecheck && yarn lint && yarn build`
  in it, outside the monorepo

## Release

After merge: publish `create-mulmoclaude-plugin` (minor: the scaffold's protocol major changed)
via `/publish` on main. The plugin range bumps reach npm with each plugin's next release; the
old `^2.1.0` peers already accept 2.3.0, so none needs a release for this.
