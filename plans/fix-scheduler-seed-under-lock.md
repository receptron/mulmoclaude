# A system task with no state entry is never caught up — seed it under the state lock (#3842)

## Problem

`computeCatchUpPlan` reads a task with no `lastRunAt` as just registered and owes it nothing, and
nothing is then written, so every boot reads it the same way: a window the host is never up for never
runs once.

MulmoTerminal seeds `lastRunAt` itself before `initScheduler`, by reading and rewriting the whole
`config/scheduler/state.json` outside `state.json.lock`. A save by another host landing between that
read and write is lost. MulmoClaude has no seed, so it still has the original bug.

## Fix

`initScheduler`, after the load and before the catch-up plan, seeds every task whose loaded entry has
no `lastRunAt` and whose schedule can fire: `lastRunAt` = the boot instant, `nextScheduledAt` = the
next window, counts and error history untouched. Each seed goes through `safeUpdateState` →
`mergeTaskState`, the same locked re-read-and-merge every other update uses, and the patch is decided
on the entry re-read under the lock — a task another host recorded meanwhile gets an empty patch.

- **The boot instant, not its window** (Codex round 1). A window reaches back before the task existed;
  a later override to a shorter interval would then owe the windows between that boundary and the
  boot. The merge never moves the cursor back, so a run in the boot's own window only adds to the
  count, and catch-up still measures from the boot.
- **One instant for every task** (Codex round 1). Taken per task inside the serial loop, a boundary
  crossed during the first write would leave later tasks starting past it, never owed it.
- **Not for a schedule that can never fire**: its starting point would become debt once repaired.

A failed seed save is logged and skipped (`safeUpdateState`): the task is then exactly as unseeded as
before, and the next boot tries again. It does not stop the scheduler. Only the tasks whose seed
landed are logged as seeded.

## Behaviour change

MulmoClaude now starts the window accounting at a system task's first boot, so the boot after a
missed window catches it up. MulmoTerminal seeded the boot instant the same way, outside the lock;
it drops its copy once this ships.

## Not here

A catch-up SKIP moves the cursor but not `nextScheduledAt`, so a skipped task can show a next time in
the past. That is the skip path's behaviour for any task that has run; this change only makes it
reachable for a task that never ran.

## Tests

`packages/core/test/scheduler/test_scheduler_state_merge.ts`, with the clock frozen mid-window:

- no state → the boot instant and the next window, under the lock, no run counted;
- an entry with `lastRunAt: null` keeps its counts and failures;
- a task with a starting point keeps it, and nothing is written;
- a schedule that can never fire gets no starting point;
- a boot past a missed window runs the catch-up once;
- a shorter schedule after the first boot owes nothing from before it;
- two tasks seeded across a boundary are both owed it;
- a run another host records while holding the lock survives.

`test_scheduler.ts`'s "persists the window it belongs to" ran a window months before the real clock,
which a seeded task can never be asked to do; it now boots the day before that window.
