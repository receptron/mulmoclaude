# `mulmoclaude plugin add / remove / list` (#3703, part 1)

## Goal

Install, remove and list runtime plugins from the launcher, instead of `npm pack` + hand-editing
`plugins/plugins.json`. The install itself is `@mulmoclaude/core/runtime-plugins`
(`installRuntimePlugin` / `uninstallRuntimePlugin`), the same calls MulmoTerminal makes
(receptron/mulmoterminal#3678, #3706, #3723), so both apps write the shared ledger the same way.

Part 2 (a separate PR) is Settings → Installed plugins and reading the ledger again while the
server runs.

## Command

```
mulmoclaude plugin add <npm name[@version|@tag]> | github:<owner>/<repo>[#tag] | <path>.tgz [--yes]
mulmoclaude plugin remove <npm name>
mulmoclaude plugin list
```

Same words, arguments, exit codes and printed lines as MulmoTerminal's, except:

- **Workspace.** MulmoClaude has no `--cwd`; the workspace is `MULMOCLAUDE_WORKSPACE_PATH`
  (the shell, then `.env` in the folder the command runs in), else `~/mulmoclaude` — the rule the
  launcher already uses for the server (`resolveWorkspacePath`, `mergeLaunchEnv`). The first line
  printed is the ledger path, so a mismatch is visible.
- **After a change.** MulmoClaude loads plugins at start, so the closing line says to restart it.
  Part 2 changes that line.

## Files

- `packages/mulmoclaude/server/utils/launcher/plugin-command.mjs` — pure: arguments, the source
  handed to core, every printed line, exit codes, the GitHub-token rule, the workspace's plugin paths.
- `packages/mulmoclaude/server/utils/launcher/plugin.mjs` — the I/O, with fetch / prompt / TTY /
  env / output injected.
- `packages/mulmoclaude/bin/mulmoclaude.js` — dispatches `plugin`, lazily, like `create-shortcut`.
- Plain `.mjs` with `.d.mts` siblings, because the launcher runs before the server and cannot import
  `.ts` (same as `create-shortcut.mjs`).

## Decisions

- `GITHUB_TOKEN` from the environment is passed to core as `githubToken` (only GitHub's API sees
  it); a GitHub 404 without a token adds a one-line hint.
- No terminal and no `--yes`: refused before any download (exit 2).
- The question has a deadline; an unanswered question installs nothing.
- The plugin paths are pinned equal to the server's `WORKSPACE_PATHS` by a test, since the `.mjs`
  cannot import them.

## Verification

- Unit tests for the pure module and for the I/O module with injected effects.
- An install from a real `.tgz` into a scratch workspace through the command, then the server
  booted on that workspace lists the plugin.
- `docs/plugin-runtime.md` Scenario 1 rewritten to the command.
