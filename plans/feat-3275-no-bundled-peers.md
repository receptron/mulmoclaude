# feat: fail a plugin build that bundles a required peer (#3275 (b))

## Rule

A required peer (in `peerDependencies`, not marked optional in `peerDependenciesMeta`) is provided by
the consumer. A copy inside the plugin's bundle is a second instance: the duplicated three and mermaid
of #3274. The build now fails when it bundles one.

The rule is not "every declared dependency is external". The #3275 discussion settled on narrowing it,
since some plugins must inline things (ledger plugins have no `node_modules` at run time). The narrowing
is the peer declaration itself: what the host must provide is what must not be bundled.

## Pieces

- `scripts/lib/bundledPeers.ts` (pure): `requiredPeers(manifest)`, `bundledPeerModules(moduleIds, peers,
  allowed)`, `normalizeModuleId`, `describeBundledPeers`. A module belongs to a peer if its path has
  `/node_modules/<name>/`, or it sits under the peer's real directory (workspace packages resolve outside
  `node_modules`). Stylesheets are skipped: a copied stylesheet duplicates bytes, not a module instance.
- `scripts/lib/noBundledPeers.ts`: a Vite plugin. It reads the package's manifest at `configResolved`,
  locates each required peer, checks every chunk's `moduleIds` in `generateBundle`, and fails with the
  package, each peer and its first bundled module.
- Every `packages/plugins/*/vite.config.ts` runs it; `test_bundledPeers.ts` fails for one that does not.

## What the first run found, and what was done

- Ledger plugins inline the `gui-chat-protocol` root (the identity `definePlugin`) while keeping
  `gui-chat-protocol/vue` external: listed as `bundled` in their configs, which already say why.
- `@mulmoclaude/common` (zero-dep, stateless helpers) is inlined by accounting / html / markdown /
  mulmoscript / spotify / x, as their configs intend, yet was a required peer. No published `.d.ts`
  names it. Marked optional, the same shape #3787 gave `zod`.
- mulmoscript-plugin bundled `@mulmocast/deck` into its View even though its config says `@mulmocast/*`
  stays external: added to `external`. The launcher declares `@mulmocast/deck` itself.

## Verification

- Unit tests for the pure functions, both directions (scoped, nested, Windows paths, near-miss names,
  malformed manifests).
- Every plugin builds. Breaking it on purpose fails the build with the peer named: bookmarks with `zod`
  no longer optional, and mulmoscript without `@mulmocast/deck` external.
