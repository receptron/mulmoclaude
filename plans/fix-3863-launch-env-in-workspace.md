# fix: the launcher ignores a `.env` inside the workspace (#3863)

## Problem

`bin/mulmoclaude.js` merges `<launch dir>/.env` into the server's environment. When the launch dir is the workspace (or inside it), that file sits in the sandbox's read-write mount, so an agent can write it and have it applied at the next launch — `DISABLE_SANDBOX=1` turns the sandbox off.

## Decision

Skip the file, with a warning, when the launch directory is the workspace or inside it. Chosen over ignoring a list of security-relevant keys: a key list enumerates bad names and misses the next one; the location rule needs no list.

## Change

- `server/utils/launch-env.mjs` (+ `.d.mts`): `findContainingWorkspace(launchDir, workspaceDirs, pathApi)` — pure; returns the workspace dir the launch dir is in or equal to, or null. `describeIgnoredLaunchEnv(envPath, workspaceDir)` — the warning line.
- `bin/mulmoclaude.js`: resolve the workspace twice — from the shell env alone, and with the file's values (the file may itself set `MULMOCLAUDE_WORKSPACE_PATH`) — compare real paths, and merge nothing when either contains the launch dir.
- `helps/error-recovery.md`: the "API key in `.env` has no effect" section names this cause.

## Tests

`test/utils/test_launchEnv.ts`: same dir, nested, sibling sharing a prefix (`/ws2` vs `/ws`), a child named `..x`, the workspace's parent, empty list, win32 paths with different case.

## Not in scope

- The server's own `<cwd>/.env` load (`yarn dev`, direct `tsx`): its cwd is the repo or package dir, not the workspace.
- `MULMOCLAUDE_LAUNCH_ENV_PATH` still names the consulted file when it was ignored, so the Gemini key guidance can point at it; the launcher's warning says to move it.
