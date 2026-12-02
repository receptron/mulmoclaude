# fix #3747: type-check tsconfig.node.json

## Problem

`tsconfig.node.json` (Vite config, `scripts/lib/**`, and the server modules they import) is only a
`references` entry of `tsconfig.json`. `vue-tsc --noEmit` does not build references and no other
`typecheck:*` script names it, so `yarn typecheck` — and CI's `lint_test` — never checks those files.

## Change

- `package.json`: new `typecheck:node` = `tsc -p tsconfig.node.json --noEmit --composite false`, added to
  the `typecheck` chain before `typecheck:packages`.
- `--composite false`: with `composite` on, `tsc --noEmit` still writes `tsconfig.node.tsbuildinfo`
  (untracked). `composite` stays in the file because the `references` entry requires it.

## Verification

- `yarn typecheck:node` passes on main after `yarn build:packages`.
- Inject a type error into `scripts/lib/devServerPort.ts`: `yarn typecheck` fails with TS2322; revert.
- No `tsconfig.node.tsbuildinfo` is left behind.
