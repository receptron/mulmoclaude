# fix #3767: run the plugin codegen inside the dev chains, after the package build

## Problem

`predev` ran `yarn plugins:codegen` before `scripts/dev.mjs`, whose first step builds the workspace packages. The
codegen imports each plugin's `meta.ts`, and `accounting/meta.ts` imports the accounting plugin's built `dist/`, so
`yarn dev` on a checkout without built packages stopped with `ERR_MODULE_NOT_FOUND`. `predev` only runs for the script
named `dev`, so `yarn dev:debug` and `yarn dev:full-build` never ran the codegen. Same shape as #3764 (`prebuild`).

## Change

- `package.json`: drop `predev`.
- `scripts/lib/devChain.mjs`: every variant runs `yarn plugins:codegen` right after its package-build step.
- `test_viteDevProxy.ts`: each chain runs the codegen after `steps[0]` and before the panes; `package.json` has no
  `predev`.

## Verification

- Fresh worktree, `yarn install --frozen-lockfile && yarn dev`: stops in `predev` before the change.
- With the change, every package `dist/` removed, `yarn dev`: package build → codegen → MCP broker → server listening →
  Vite ready; the committed `_generated/*.ts` barrels are unchanged afterwards.
- The new tests fail against the old `devChain.mjs` / `package.json` and pass with the change.
