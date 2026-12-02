# fix: Vite configs load under `configLoader: 'native'` (#3738)

## Goal

Every `vite.config.ts` loads with Vite's native config loader, which Vite plans to make the default.
The build keeps using today's default (bundle) loader; this only removes what the native loader rejects.

## Changes

1. Plugin configs importing `../../../scripts/lib/pluginViteConfig` → add `.ts`.
2. Plugin configs using `__dirname` → `import.meta.dirname`.
3. Root `vite.config.ts`: add `.ts` to the `./scripts/lib/*` and `ownerTokenHandoff` imports.
4. Modules the root config reaches: `scripts/lib/devServerPort.ts` imports `envCoerce.js`, which only exists as
   `envCoerce.ts` → import the `.ts` file.
5. `tsconfig.node.json` type-checks those files: enable `rewriteRelativeImportExtensions` so `.ts` specifiers
   type-check without `noEmit` (the project is `composite`).

## Verification

- Probe: load all configs with `loadConfigFromFile(..., "native")` — before: 11 fail; after: all load.
- `yarn format`, `yarn build:packages`, `yarn typecheck`, `yarn lint`, `yarn build` — the bundle loader still works.
