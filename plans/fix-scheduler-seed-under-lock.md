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

**The first tick after start-up leaves alone what start-up covered** (`runScheduled`,
`isCoveredByStartup` in `startup-coverage.ts`). The first tick looks back over the interval before it,
and the ticker may start before init, so it can be handed a window that began before this process
started (the task did not exist here then; a missed window is the catch-up plan's to owe), or one
start-up ran or skipped. Neither is run. The windows start-up ran or skipped are kept in memory, so a
save that failed does not turn one back into a window the tick runs.

It reads only what this process knows, never the shared cursor: that may be another host's starting
point rather than a run, and gating on it took a window from a host that was already up for it when a
peer booted just after the boundary (round 6). A run another host saved is therefore not read before a
tick and can still be repeated — as every window could be before this change. Cross-host
exactly-once is not this PR.

The rounds that got here (1-6, on the PR): the starting point and the first run met wrongly in several
ways — a window seed owed pre-registration windows (repeatedly under the planner's cap); an instant
seed made the boot window's run "late" and lose its outcome; special cases in `runStatePatch` broke
other history shapes; a gate on the shared cursor lost a window across hosts. `runStatePatch` and
`state-merge.ts` are as on main.

A failed seed save is logged and skipped (`safeUpdateState`): the task is then exactly as unseeded as
before, and the next boot tries again. It does not stop the scheduler. The tasks found at the starting
time afterwards are logged; one another host started at the same instant is listed too.

## Behaviour change

MulmoClaude now starts the window accounting at a system task's first boot, so the boot after a
missed window catches it up. MulmoTerminal seeded the same instant, outside the lock; it drops its
copy once this ships.

## Accepted limit (decided by the owner after round 7)

Two hosts on one workspace booting either side of a boundary, the later one seeding before the earlier
one has loaded the file, can cost that window once: the earlier host was up for it, but the shared
cursor now holds the later host's starting point, so its run is counted without its result, or is not
run at all if registration lands after the first tick. Closing it needs a persisted mark telling a
starting point from a run, a new on-disk field; not done here.

A catch-up skip that moves the cursor now also recomputes `nextScheduledAt`, so a skipped task does
not show a next time already gone.

## Not here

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

`test_startup_coverage.ts` covers `isCoveredByStartup` both ways (before/at/after the start, handled windows, unparsable times). New adapter tests also cover a peer's later starting point (the host already up runs the window once), a failed catch-up save and a skip saved or not (each asserting the warning and the file), and a failed starting point (logged, siblings seeded, retried on the next boot).
`test_scheduler.ts`'s "persists the window it belongs to" now boots the day before its window, and its
feed test ticks the next window (the boot's own began before the starting point) and asserts the run
was counted.
