# feat: a bundled skill that builds a plugin with the user (#3729)

The agent helps the user make a gui-chat-protocol plugin: ask what it is for, scaffold it from
`create-mulmoclaude-plugin`, build, pack, install it into this workspace, try it, and repeat after
every change. MulmoTerminal has the same skill (`mulmoterminal-plugin-create`, receptron/mulmoterminal#3736).

## Decided with the user (2026-12-03)

- Same flow as MulmoTerminal.
- Skill name: `mc-mulmoclaude-plugin-create` (the `mc-` prefix is what lets the preset sync ship and
  refresh it without touching a user's own skills).
- A "Make a plugin" button in Settings → Installed plugins starts it.
- The agent installs through a new MCP tool when it runs on this machine (no sandbox). The agent's shell
  has no token for the server's API, and the tool goes through core's install like the CLI does.
- **Not in the sandbox** (decided after Codex's review): the installed plugin runs in the server, so
  installing from the Docker sandbox would be a way out of it — the rule `activeTools.ts` already applies
  to `presentBrep`. There the skill stops after `npm pack` and gives the user the
  `npx mulmoclaude plugin add <file>` command to run.
- The source lives in the workspace at `plugins/src/<name>`, so the sandbox reaches it. The ledger
  watcher reacts only to `plugins.json` and `.tgz` directly under `plugins/`, so building there does
  not trigger a reload.

## Two PRs

1. **The install tool** (this branch): MCP tool `installWorkspacePlugin({ path })`.
   - `path` names a `.tgz` inside the workspace, relative or absolute. A pure function refuses anything
     outside it; core's `resolvesInside` then refuses a missing file or a link that leads out.
   - Installs with core's `installRuntimePlugin("file:<absolute>")`, the same code as the CLI and the
     Settings tab (ledger lock, same-entry checks). No confirmation step: on this machine the agent can
     already run the CLI itself; the skill has the user approve the spec before anything is built.
   - `runsHostCode`: neither offered to nor callable by an agent in the sandbox (the route refuses too).
   - Offered to every role (`alwaysActive`) otherwise, so the skill works whichever role is selected.
2. **The skill, the button, the docs**: `packages/core/assets/skills-preset/mc-mulmoclaude-plugin-create/SKILL.md`,
   the Settings button (8 locales), `docs/plugin-development.md` / `docs/plugin-runtime.md`. Needs a core
   publish (the skill is a core asset); ships to users with the next launcher publish.
