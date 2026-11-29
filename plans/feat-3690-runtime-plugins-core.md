# feat: move the runtime-plugin loader's host-independent half into @mulmoclaude/core (#3690)

## Goal

MulmoTerminal will read the same runtime-plugin ledger (`~/mulmoclaude/plugins/plugins.json`) as this
app (receptron/mulmoterminal#3642). Two hosts parsing one ledger with two implementations is how a
plugin ends up working in only one of them, so the parsing, entry resolution, extraction and loading
move into a shared subpath: `@mulmoclaude/core/runtime-plugins`.

## Split

#3690 is delivered in two PRs, because they are right or wrong for different reasons:

1. **This PR — extraction only, behaviour unchanged.** Code moves verbatim; the host keeps thin
   wrappers that inject what is host-specific. Verified by running old and new side by side.
2. **Next PR — the new install half**: parsing an install source (`<npm name>[@<version>]` /
   `github:owner/repo[#tag]`), fetching a tgz from npm or a GitHub release, the optional ledger field
   `source`, validation before install, and ledger writes.

## What moves (this PR)

`packages/core/src/runtime-plugins/`:

| file | from | contents |
|---|---|---|
| `ledger.ts` | `server/utils/files/plugins-io.ts` | `LedgerEntry`, `isLedgerEntry`, `parseLedger` (was `sanitiseLedger`) |
| `packageJson.ts` | `server/plugins/runtime-loader.ts` | `PackageJson`, `toPackageJson`, `resolveEntrySpecifier` and the `exports` walkers |
| `extract.ts` | same | `EXTRACT_MARKER`, `isCacheValid`, `extractTgz` |
| `load.ts` | same | `RuntimePlugin`, `ensureInsideBase`, `resolveExecute`, the OAuth alias read, `loadPluginFromCacheDir`, `prepareLedgerEntry` (the anchor / exists / extract half of `loadOne`) |

What stays in the host, because it is host-specific:

- `readLedger()` — reads `WORKSPACE_PATHS.pluginsLedger` with `loadJsonFile`, then `parseLedger`.
- `readPluginAsset` — uses the host's verified-scope file mount.
- `makeStubRuntime` — typed as `MulmoclaudeRuntime`, a host extension of `PluginRuntime`.
- `loadRuntimePlugins` and a `loadPluginFromCacheDir` wrapper that supplies the stub runtime and
  the host logger, so `preset-loader`, `dev-loader` and the tests keep calling the same function.

Injected rather than imported by core:

- **the logger** — `{ info, warn, error }(message, data)`; the host adapter prefixes `plugins/runtime`
  exactly as the old calls did, so log lines are unchanged.
- **the runtime for a factory plugin** — `runtimeFor(name)`, called only when the module is a factory,
  as before.
- **the two roots** (`plugins/`, `plugins/.cache/`) for `prepareLedgerEntry`.

`isRecord` / `hasStringProp` come from `@mulmoclaude/common`, the same functions the host used.

## Verification

- The pre-existing suite (`test/plugins/test_runtime_loader*.ts`, the integration tests) runs against
  the new code with only its import lines changed.
- A throwaway harness runs the old functions (copied verbatim) beside the new ones over generated
  inputs — ledger values, `package.json` shapes including every `exports` form, carriers for
  `resolveExecute` — comparing whole results including throws, mutation-checked before its zero is
  trusted. Its generators become a permanent test in `packages/core/test/runtime-plugins/`.
- Boot the app with a plugin in a scratch workspace ledger and confirm it loads and renders.
