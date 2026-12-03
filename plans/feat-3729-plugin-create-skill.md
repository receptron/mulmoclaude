# feat: a bundled skill that builds a plugin with the user (#3729)

The agent helps the user make a gui-chat-protocol plugin: ask what it is for, scaffold it from
`create-mulmoclaude-plugin`, build, pack, install it into this workspace, try it, and repeat after
every change. MulmoTerminal has the same skill (`mulmoterminal-plugin-create`, receptron/mulmoterminal#3736).

## Decided with the user (2026-12-03)

- Same flow as MulmoTerminal.
- Skill name: `mc-mulmoclaude-plugin-create` (the `mc-` prefix is what lets the preset sync ship and
  refresh it without touching a user's own skills).
- A "Make a plugin" button in Settings → Installed plugins starts it.
- The agent installs through a new MCP tool, not `npx mulmoclaude plugin add`: in the sandbox the
  container is thrown away after each turn with no npm cache, so `npx` downloads the whole launcher on
  every reinstall; and the agent's shell has no token for the server's API — only MCP tools do.
- The source lives in the workspace at `plugins/src/<name>`, so the sandbox reaches it. The ledger
  watcher reacts only to `plugins.json` and `.tgz` directly under `plugins/`, so building there does
  not trigger a reload.

## Two PRs

1. **The install tool** (this branch): MCP tool `installWorkspacePlugin({ path })`.
   - `path` names a `.tgz` inside the workspace: workspace-relative, or absolute in either the host's
     or the sandbox's coordinates (`/home/node/mulmoclaude/...`). A pure function maps it to the host
     path and refuses anything outside the workspace; core's `resolvesInside` then refuses a link that
     leads out.
   - Installs with core's `installRuntimePlugin("file:<absolute>")`, the same code as the CLI and the
     Settings tab (ledger lock, same-entry checks). No confirmation step: the skill has the user
     approve the spec before anything is built.
   - Answers with what was installed and that it is offered from the next message (the ledger reload).
   - Offered to every role (`alwaysActive`), so the skill works whichever role is selected.
2. **The skill, the button, the docs**: `packages/core/assets/skills-preset/mc-mulmoclaude-plugin-create/SKILL.md`,
   the Settings button (8 locales), `docs/plugin-development.md` / `docs/plugin-runtime.md`. Needs a core
   publish (the skill is a core asset); ships to users with the next launcher publish.
