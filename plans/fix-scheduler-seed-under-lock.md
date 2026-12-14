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
no `lastRunAt` and whose schedule can fire: `lastRunAt` = the window the boot falls in,
`nextScheduledAt` = the next window, counts and error history untouched. Each seed goes through
`safeUpdateState` → `mergeTaskState`, the same locked re-read-and-merge every other update uses, and
the patch is decided on the entry re-read under the lock — a task another host recorded meanwhile
gets an empty patch.

- **A window, as a run records.** A run's `lastRunAt` is its window, so a first run in the boot's own
  window is current and records its result, cursor and next time like any run — including a success
  replacing failure history carried on a `lastRunAt: null` entry. Rounds 1 and 2 tried the boot
  INSTANT instead; every run in the boot's window was then older than the cursor, which needed a
  special case in `runStatePatch` (round 2), which mis-handled carried history (round 3). The window
  needs no special case anywhere, and `runStatePatch` is as on main.
- **The accepted cost**: a schedule shortened before the first run owes the windows between the
  starting window and the boot — under runOnce, one run.
- **One boot time for every task.** All starting windows are computed from one clock reading before
  the first write, so a boundary crossed during the writes cannot fall between two tasks.
- **Not for a schedule that can never fire**: its starting point would become debt once repaired.

A failed seed save is logged and skipped (`safeUpdateState`): the task is then exactly as unseeded as
before, and the next boot tries again. It does not stop the scheduler. Only the tasks whose seed
landed are logged as seeded.

**Caught up, then ticked** (round 2). The ticker can already be running when init runs (MulmoClaude
starts it without awaiting init), and its first tick looks back over the interval before it, so a
boundary crossed during init was due to both. Init remembers the window it caught up per task, and
the first scheduled callback for that same window does nothing; a first callback for any other window
runs. This held before for any task with a cursor; the seed only adds the first boot.

## Behaviour change

MulmoClaude now starts the window accounting at a system task's first boot, so the boot after a
missed window catches it up. MulmoTerminal seeded the wall-clock instant the same way, outside the
lock; it drops its copy once this ships, and then gets the window.

## Not here

- A catch-up SKIP moves the cursor but not `nextScheduledAt`, so a skipped task can show a next time
  in the past. The skip path's behaviour for any task that has run.
- Catch-up enumerates a capped batch of windows before the policy picks, so after a long gap a runOnce
  task can catch up an old window on several boots in a row. The planner's behaviour for any cursor.

## Tests

`packages/core/test/scheduler/test_scheduler_state_merge.ts`, with the clock frozen mid-window:

- no state → the boot's window and the next window, under the lock, no run counted;
- an entry with `lastRunAt: null` keeps its counts, failures, result, message and duration;
- a task with a starting point keeps it, and nothing is written;
- a schedule that can never fire gets no starting point;
- a boot past a missed window runs the catch-up once;
- a shorter schedule after the first boot owes at most one run;
- the first run in the boot's window replaces carried history with its own result;
- two tasks seeded across a boundary are both owed it, the first tick does not repeat it, and a first
  callback for a later window runs;
- a first run in a window that began just before the boot records its outcome;
- a run another host records while holding the lock survives.

`test_scheduler.ts`'s "persists the window it belongs to" ran a window months before the real clock,
which a seeded task can never be asked to do; it now boots the day before that window. Its feed test
now asserts the run was counted.
