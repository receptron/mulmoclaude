# fix: a scheduler reload overtakes a run that is still being saved (#3830)

## Problem

The issue reported two ways a stale snapshot rolls state back:

- Two hosts on one workspace each save their whole in-memory map.
- One host re-runs `initScheduler` to reload (MulmoTerminal does when the built-in task set
  changes in Settings) while a run is being saved.

## What was already fixed

The two-host half is closed on main by #3835. Every update goes through one in-process queue,
attempts a cross-process lock, re-reads `config/scheduler/state.json`, and merges its one entry
(`mergeStateMaps`: the file wins for every task it holds). A save never writes back a counter
it did not just read.

## What was still open

`initScheduler` loaded the file outside that queue. Reproduced on main with a test that holds a
run's save at the writer and reloads meanwhile:

- the reload read the file before the save landed;
- catch-up was planned without that run, and its window ran again;
- the in-memory map, which the task list serves, missed the run until the next save.

On disk nothing was rolled back: the late save still merged its entry, and the next update reads
the file again.

## Change

`initScheduler`'s load runs through the same queue as updates (`enqueueStateWork`), so it starts
after every update asked for before it has saved. Only the load is queued, not the whole of init:
catch-up skips and runs queue their own updates, and queueing init around them would deadlock.

## Not changed

- A reload does not wait for a system task that is still running, only for saves already queued.
  A run still executing has not asked to save yet. The host drains its own runs before a reload
  (MulmoTerminal's `inFlight`).
- The cross-process lock stays best effort (a linked path or a lock timeout proceeds without it);
  the re-read and merge happen either way.

## Tests

`packages/core/test/scheduler/test_scheduler_state_merge.ts`: a reload during a held save does not
run the window again, and both the file and the served state count the run once. Fails on main.

## Versions

core 7.13.2; every workspace consumer's core range moves to `^7.13.2`.
