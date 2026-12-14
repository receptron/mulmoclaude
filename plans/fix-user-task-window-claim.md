# User tasks: one run per window across hosts (#3836)

MulmoClaude and MulmoTerminal both read `<workspace>/config/scheduler/tasks.json` and register
each enabled entry as `user.<id>` on their own in-memory task manager. With MulmoTerminal on the
managed workspace, each fires on its own tick, so a prompt runs twice per window
(receptron/mulmoterminal#4022).

## Change

- **Core: `createWindowClaimer(log)`** (`packages/core/src/scheduler/window-claim.ts`). `claim(root,
  taskId, schedule, now)` computes the latest window at or before `now` with the same rule the
  skill scheduler uses, claims it with `claimScheduledWindow`, and prunes old claims at most
  daily. It answers whether to run. The window rule lives in core so both hosts compute the same
  window.
- **Core: the occasional prune is shared.** `pruneClaimsOccasionally` moved from the skill
  scheduler into `skill-claim.ts`, unchanged, so both claimers use it.
- **MulmoClaude: `user-tasks.ts`** claims under the workspace before each scheduled run.
  `UserTaskDeps` takes `workspaceRoot`, which registration also reads `tasks.json` from (the same
  path as before in production). A manual run takes no claim.

## Not changed

- The claim ids are the task-manager ids (`user.<id>`), so both hosts claim the same file.
- Run history is still saved by each host as a whole map (receptron/mulmoclaude#3835).
- MulmoTerminal adopts the helper once a core release ships it.

## Tests

- `packages/core/test/scheduler/test_window_claim.ts`: once per window, next window, two
  claimers, daily naming, a schedule with no window, logging, prune cadence, linked directory.
- `packages/mulmoclaude/test/skills/test_user_tasks_claim.ts`: a registered task runs once per
  window with its claim in the workspace, and not at all in a window another host claimed.
