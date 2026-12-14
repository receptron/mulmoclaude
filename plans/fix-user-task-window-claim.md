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
  scheduler into `skill-claim.ts` with the same daily threshold, so both claimers use it; it is
  keyed by root and task (below).
- **Core: an interval window is its index times the library's period.** Stepping one period
  back from the next window gave a value one tick off the boundary when the period is not whole
  milliseconds, so two hosts could claim one window under two names. Below a millisecond every instant a
  `Date` can name starts its own window, so the window is named by that instant.
- **Core: a claim file is named by whole milliseconds.** An interval that is not whole seconds can
  put a window on a fraction, and only an all-digit name is pruned.
- **MulmoClaude: a tick runs the task as it is now.** The task manager picks its definitions before
  it runs them, so a refresh can remove or change a task in between. The tick looks the task up
  when it runs, skips one that is gone or whose schedule changed, and uses the current prompt.
  A refresh waits for every claim in progress to start its chat before it swaps registrations, as
  the skill scheduler does (`isSameSchedule` moved to `schedule-window.ts` for both). It waits for
  the START only: a chat that itself refreshes the list would otherwise wait on itself.
- **MulmoClaude: a tick belongs to its registration.** `registerUserTasks` copies what it is
  given, and each live task records the registration
  (workspace, task manager, `startChat`) it came from. A definition picked under an earlier one
  does not run, the run claims and dispatches through its own registration, and a refresh
  removes the old tasks from the task manager they were registered on.
- **Core: the occasional prune is kept per root and task**, so one claimer serving the same id
  under two roots prunes both.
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
  window with its claim in the workspace, and not at all in a window another host claimed; a
  picked definition does not run after its task was removed or rescheduled, runs the current
  prompt after a prompt edit, and a refresh started during a claim finishes after the chat starts.
