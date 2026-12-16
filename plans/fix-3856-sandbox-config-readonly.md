# fix: the Docker sandbox cannot rewrite `<workspace>/config/` (#3856)

## Problem

The sandbox bind-mounts the workspace read-write and overlays only `plugins/` read-only. `config/mcp.json` entries with `stdio` + `hostExecInDocker: true` are started on the host, so an agent inside the sandbox can reach host command execution by adding an entry, without any token. `config/settings.json` is in the same position.

## Who writes `config/` (traced before the change)

The agent's own file tools run inside the sandbox; MCP tools write through the host server and are not affected by mounts.

| path | written by | read-only in the sandbox |
|---|---|---|
| `mcp.json`, `settings.json` | host server (`server/system/config.ts`) | the vector this closes |
| `roles/` | `manageRoles` / the Roles screen (host) | unaffected, except a hand-placed file that needs renaming: the user does it on the host |
| `helps/` | launcher; agent only reads | unaffected |
| `collections-registries.json`, `plugins/` | host routes | unaffected |
| `scheduler/tasks.json`, `scheduler/overrides.json` | the `mc-manage-automations` preset skill has the agent Write/Edit `tasks.json` | would break |
| `marp-themes/*.css` | the agent, if asked to add a theme | would break |

## Change

- `server/agent/config.ts` `dockerBindMountArgs`: mount `config/` read-only over the workspace, then `config/scheduler/` and `config/marp-themes/` writable over that (the `plugins/` + `plugins/src` pattern).
  - A user task is a prompt + role run through `startChat()`, so in Docker mode it runs inside the sandbox; a writable `tasks.json` reaches no host execution.
  - A Marp theme is CSS only.
- `server/workspace/paths.ts`: add `schedulerConfig: "config/scheduler"`; add it and `marpThemes` to `EAGER_WORKSPACE_DIRS`, because Docker creates a missing bind source owned by root.

## Tests

- `test/agent/test_agent_config.ts`: `config/` is mounted `:ro` after the workspace, and `config/scheduler` / `config/marp-themes` are mounted writable after `config/`.

## Not in scope

- Moving host-executed settings out of the workspace (the other option in #3856).
- Switching `mc-manage-automations` to the host-side `manageAutomations` tool.
- #3855 (the session token readable from the sandbox) — PR #3858.
