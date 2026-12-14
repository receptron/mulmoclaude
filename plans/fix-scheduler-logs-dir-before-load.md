# fix: a logs path that cannot be created stops the scheduler before it loads state (#3829)

## Problem

The issue reported two things:

- A save made while core's in-memory state map was unloaded (init failed before the load, or had
  not finished) replaced `config/scheduler/state.json` with that one task.
- `initScheduler` created `data/scheduler/logs` before loading state, so a failing `mkdir` there
  (a regular file at that path gives `EEXIST` or `ENOTDIR`) rejected start-up before the load.

## What was already fixed

The erasure is closed in core on main by #3835 (each update re-reads the file and merges its one
task, under a best-effort cross-process lock that is skipped on a linked path or a timeout, with
updates from one process queued) and #3833 (a file that cannot be read refuses the update instead
of loading as empty). The library's own `updateAndSave` still writes the map it is given; nothing
in this repo calls it.
Reproduced against main before this change: a run recorded before init, and a run recorded after
the logs `mkdir` rejected init, both kept every other task's record.

## Change

- `initScheduler` no longer creates the logs directory. `appendLogEntry` in
  `@receptron/task-scheduler` already creates it on every append (`LogDeps.ensureDir`), so the
  `mkdir` at start-up did nothing a run needs and could only stop the state load.
- With the logs path broken, the state loads, system tasks are caught up and registered, and each
  run's log append fails and warns "log persistence failed" as it already did.
- `config/scheduler/` is still created at start-up: if it cannot be, there is no state to load.

## Decision

A broken logs path costs the run logs and nothing else; it does not stop system tasks. That is
what the issue asks ("a failing logs mkdir should not stop the state from loading") and matches
how a failed state save is treated: runs continue, the failure is logged.

## Tests

`packages/core/test/scheduler/test_scheduler_state_merge.ts`:

- a regular file at the logs path: init resolves, an overdue system task is caught up and
  registered, the saved count is served, runs warn about logs and merge into the file. Fails on
  the old adapter.
- a run recorded before init merges into the saved history.

## Not changed

- A task id of `__proto__` is dropped by the library's `saveState` (it assigns into a plain object).
  Pre-existing, deferred in #3839 as well; host ids are prefixed, and the fix belongs in
  `@receptron/task-scheduler` with its own release.

## Versions

core 7.13.1; every workspace consumer's core range moves to `^7.13.1`.
