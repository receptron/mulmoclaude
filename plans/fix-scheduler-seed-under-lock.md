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
no `lastRunAt`: `lastRunAt` = the window the boot falls in (a window, as a run records — not the wall
clock), `nextScheduledAt` = the next window, `totalRuns` untouched. Each
seed goes through `safeUpdateState` → `mergeTaskState`, the same locked re-read-and-merge every other
update uses, and the patch is decided on the entry re-read under the lock — a task another host
recorded meanwhile gets an empty patch.

A failed seed save is logged and skipped (`safeUpdateState`): the task is then exactly as unseeded as
before, and the next boot tries again. It does not stop the scheduler.

## Behaviour change

MulmoClaude now starts the window accounting at a system task's first boot, so the boot after a
missed window catches it up. MulmoTerminal's behaviour is unchanged once it drops its own seed
(receptron/mulmoterminal, after this ships).

## Tests

`packages/core/test/scheduler/test_scheduler_state_merge.ts`:

- no state → seeded with the boot's window, under the lock, `totalRuns` 0, a next time set;
- a task with a starting point keeps it and nothing is written;
- after the seed, a boot past a missed window runs the catch-up once;
- a run another host records while holding the lock survives the seed.

`test_scheduler.ts`'s "persists the window it belongs to" ran a window months before the real clock,
which a seeded task can never be asked to do (the seed is the boot's window, and a later run's window
cannot precede it); it now boots the day before that window.
