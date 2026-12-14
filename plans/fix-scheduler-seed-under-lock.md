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
no `lastRunAt` and whose schedule can fire: `lastRunAt` = the boot time (one clock reading for every
task, taken before init's first read, so a boundary crossed during the load is still owed), `nextScheduledAt` = the next window, counts and error history untouched. Each seed goes through
`safeUpdateState` → `mergeTaskState`, the same locked re-read-and-merge every other update uses, and
the patch is decided on the entry re-read under the lock — a task another host recorded meanwhile
gets an empty patch. A schedule that can never fire gets none: its starting point would become debt
once repaired.

**A scheduled callback for a window this process has already covered does nothing** (`runScheduled`,
`isAccountedFor`). The first tick looks back over the interval before it, and the ticker may start
before init, so it can be handed a window at or before the cursor: one init just caught up or skipped,
or one that began before the task's starting point. None is run. Init also remembers in memory the
window it caught up or skipped for each task, so a save that failed does not turn that window back
into one the tick runs (round 5).

Only what this process has seen counts. A run another host saved after this process last read the
file is not read before a tick, so it can still be repeated — as every window could be before this
change. Cross-host exactly-once is not this PR. This one rule is where
rounds 1-4 ended up; the cases they patched one at a time were each an instance of it:

- the boot TIME, not its window, as the starting point: a window reaches back before the task existed,
  and a schedule shortened later owed the windows since (round 1), repeatedly once the planner's cap
  on enumerated windows applied (round 4);
- but with the time, the first tick could run the boot's own window, which is older than the cursor:
  `runStatePatch` counts such a run and drops its outcome (round 2), and every patch to that merge rule
  failed on another history shape (rounds 3-4). The window is not run at all now, and `runStatePatch`
  is as on main;
- a boundary crossed during init was due to both the catch-up and the first tick (round 2); the
  catch-up moves the cursor to it, so the tick finds it covered.

A failed seed save is logged and skipped (`safeUpdateState`): the task is then exactly as unseeded as
before, and the next boot tries again. It does not stop the scheduler. The tasks found at the starting
time afterwards are logged; one another host started at the same instant is listed too.

## Behaviour change

MulmoClaude now starts the window accounting at a system task's first boot, so the boot after a
missed window catches it up. MulmoTerminal seeded the same instant, outside the lock; it drops its
copy once this ships.

## Not here

- A catch-up SKIP moves the cursor but not `nextScheduledAt`, so a skipped task can show a next time
  in the past. The skip path's behaviour for any task that has run.
- Catch-up enumerates a capped batch of windows before the policy picks, so after a long gap a runOnce
  task can catch up an old window on several boots in a row. The planner's behaviour for any cursor.

## Tests

`packages/core/test/scheduler/test_scheduler_state_merge.ts`, with the clock frozen mid-window:

- no state → the boot time and the next window, under the lock, no run counted;
- an entry with `lastRunAt: null` keeps its counts, failures, result, message and duration;
- a task with a starting point keeps it, and nothing is written;
- a schedule that can never fire gets no starting point;
- a boot past a missed window runs the catch-up once;
- a shorter schedule after the first boot owes nothing, over several later boots;
- a window that began before the starting point is not run by the first tick;
- carried history is replaced by the first run after the starting point;
- two tasks seeded across a boundary are both owed it once, and a first callback for a later window runs;
- a run another host records while holding the lock survives.

`test_state_merge.ts` covers `isAccountedFor` both ways (at, before, after, null, unparsable).
`test_scheduler.ts`'s "persists the window it belongs to" now boots the day before its window, and its
feed test ticks the next window (the boot's own began before the starting point) and asserts the run
was counted.
