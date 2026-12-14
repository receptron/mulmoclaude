# fix: an unreadable scheduler state file is refused, not read as empty (#3833)

## Problem

`loadState` (`packages/scheduler/src/state.ts`) answered an empty map for any read or parse
failure, not only for a missing file. `initScheduler` then started with no history, and the next
save wrote a map holding only the new run, dropping every other task's record. MulmoTerminal's
state seed calls the same `loadState`.

## Decision

- Only a missing file is empty, decided by the read itself: a read rejected with code `ENOENT`.
  There is no separate existence check, because `existsSync` also answers false for a path it
  failed to look up (a link loop, a permission error on a parent), which is not "missing".
  `StateDeps.exists` is gone.
- Any other read error rejects, naming the file, with the original error as `cause`.
- Content that is not valid JSON, not a JSON object, or has an entry whose present fields are not
  of their type rejects too. The user chose "refuse, like an I/O error" over "back it up and
  start empty", so the file stays for a person to inspect. The JSON error leaves the parser's
  message (which quotes the file's text) in `cause`, not in the message a host logs.
- Core reads `state.json` only when it is a regular file or absent (`lstat` before every load).
  A dangling link would otherwise read as missing and a live one would be replaced by the next
  save's rename; a FIFO would block the read.
- The parse rules are a pure `parseStateFile` in `packages/scheduler/src/state-parse.ts`, with
  the permitted form of each field in one table.

## What stops, and what does not

- At start-up a refused load makes `initScheduler` reject. MulmoClaude's launcher registers
  scheduled skills and user tasks only after it resolves, so nothing scheduled runs until the
  file is fixed and the server restarted. `refreshUserTasks` / `refreshScheduledSkills` do
  nothing before the first registration, so a later refresh does not start them either.
- If the file goes bad while the server runs, registered tasks keep running and their runs are
  still logged; each state update reads the file again before saving (it attempts the lock
  first), and is refused and logged.

## Why no separate "loaded" gate in core

The issue proposed refusing to record a run until a load had succeeded. Since #3835 every state
update reads the file again before it saves, so an update can only save after a successful read
of the file it replaces, and a read that succeeds later merges onto what the file holds.

## Versions

- `@receptron/task-scheduler` 2.0.0: `loadState` rejects where it answered an empty map, and
  `StateDeps` loses `exists`.
- `@mulmoclaude/core` 7.13.0 depends on task-scheduler `^2.0.0` directly instead of as a peer:
  a host pinned to 1.x (the shipped launcher, MulmoTerminal) can take core 7.13 without a peer
  conflict, and core still gets the stricter load. Core stays on 7.x because published plugins
  carry a `^7` peer range on it.
- Publish task-scheduler before core.

## Not changed

- A host's own direct use of task-scheduler 1.x (MulmoTerminal's state seed today) keeps reading
  an unreadable file as empty until it moves to 2.x.
- No automatic retry: once the file is fixed, the server has to restart.
- `saveState` writing a task id of `__proto__` into a plain object is pre-existing and left alone.

## Tests

- `test_state_parse.ts`: every field in each permitted form, an unknown field kept, each refusal
  by name, and the file's content absent from the message.
- `test_state.ts`: ENOENT is the only empty answer; EACCES, ELOOP, EIO, ENOTDIR, EISDIR and an
  uncoded error reject.
- Core adapter:
  - the issue's repro (mode 000, 42 runs) keeps the file and recovers once readable;
  - invalid JSON stops start-up, is left byte for byte, and the run is still logged;
  - when only the read after start-up fails, by content or by permission, the run is refused,
    the history stays, and the next run after the repair is recorded;
  - a directory, and a dangling link, at `state.json` are refused and left in place.
- The permission cases are skipped on Windows and as root, the link case on Windows.
