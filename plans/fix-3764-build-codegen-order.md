# fix #3764: run the plugin codegen after build:packages in `yarn build`

## Problem

`prebuild` ran `yarn plugins:codegen` before `build`'s own `yarn build:packages`. The codegen imports each
plugin's `meta.ts`; `accounting/meta.ts` imports the accounting plugin's built `dist/`, so on a checkout with no
built packages `yarn build` failed with `ERR_MODULE_NOT_FOUND`. CI always runs `build:packages` first, so it never
showed there.

## Change

- `package.json`: drop `prebuild`; `build` runs `yarn plugins:codegen` right after `yarn build:packages`.
- The generated barrels (`packages/mulmoclaude/src/plugins/_generated/*.ts`) are committed and checked in CI with
  `--check`, so the order change does not change what is built.
- Out of scope: `predev`, which has the same order.

## Verification

- Fresh worktree, `yarn install --frozen-lockfile && yarn build`: fails before the change (observed on `7cf006b63`),
  passes after it.
- After the build, `git status` shows no change to the generated barrels.
