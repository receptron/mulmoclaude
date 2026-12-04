# fix: zod is an optional peer of the loader plugins that bundle it (#3275)

## Problem

bookmarks / debug / recipe-book / spotify / edgar / google / email declare `zod` in
`peerDependencies`, but their builds inline zod (it is not in `external`), because the
runtime loader reads them from a cache with no `node_modules`. The runtime never uses a
host's zod, yet npm 7+ installs a required peer and warns when it conflicts.

Their published `dist/*.d.ts` do import types from `zod`, so dropping the peer outright
would leave a TypeScript consumer without the types.

## Decision (with the user)

Keep `zod` in `peerDependencies` and mark it optional with `peerDependenciesMeta`. The
range still tells a TypeScript consumer which zod the types expect; nothing is installed
or warned about for a host that has none.

## Changes

- `peerDependenciesMeta: { zod: { optional: true } }` in the seven plugins.
- The same in the scaffold template (`create-mulmoclaude-plugin`), whose server bundle also
  inlines zod.
- `test_toolchain_sync.ts`: the template's `peerDependenciesMeta` must equal
  bookmarks-plugin's.

## Not in this PR

- The build-time check for npm-facing bundles (#3275 (b)) — a separate PR.
- Publishing: the manifests reach npm with each package's next release.
