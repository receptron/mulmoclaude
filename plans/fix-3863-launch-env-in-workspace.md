# fix: the launcher ignores a `.env` inside the workspace (#3863)

## Problem

`bin/mulmoclaude.js` merges `<launch dir>/.env` into the server's environment. When the launch dir is the workspace (or inside it), that file sits in the sandbox's read-write mount, so an agent can write it and have it applied at the next launch — `DISABLE_SANDBOX=1` turns the sandbox off.

## Decision

Skip the file, with a warning, when the launch directory is the workspace or inside it. Chosen over ignoring a list of security-relevant keys: a key list enumerates bad names and misses the next one; the location rule needs no list.

## Change

- `server/utils/launch-env.mjs` (+ `.d.mts`): `findContainingWorkspace(launchDir, workspaceDirs, pathApi)` — pure; returns the workspace dir the launch dir is in or equal to, or null. `describeIgnoredLaunchEnv(envPath, workspaceDir)` — the warning line.
- `bin/mulmoclaude.js`: resolve the workspace twice — from the shell env alone, and with the file's values (the file may itself set `MULMOCLAUDE_WORKSPACE_PATH`) — compare real paths, and merge nothing when either contains the launch dir.
- `planLaunchEnv` (pure, in `launch-env.mjs`) holds the launcher's decision so it is tested; `bin/mulmoclaude.js` only does I/O.
- The launcher sets `MULMOCLAUDE_LAUNCH_ENV_IGNORED=1` when it refused the file (or would have); `launchRouteFacts` then reports no env file, and the missing-key message points at Settings → Gemini (plus `export` off the icon route) instead of the refused file. `/api/health` sends `null`, which Settings already renders as a plain `.env`.
- `helps/error-recovery.md` and `helps/gemini.md` name this cause.

## Tests

`test/utils/test_launchEnv.ts`: same dir, nested, sibling sharing a prefix (`/ws2` vs `/ws`), a child named `..x`, the workspace's parent, empty list, win32 paths with different case.

## Not in scope

- The server's own `<cwd>/.env` load (`yarn dev`, direct `tsx`): its cwd is the repo or package dir, not the workspace.
