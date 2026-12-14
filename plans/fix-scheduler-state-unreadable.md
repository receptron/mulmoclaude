# fix: an unreadable scheduler state file is refused, not read as empty (#3833)

## Problem

`loadState` (`packages/scheduler/src/state.ts`) answered an empty map for any read or parse
failure, not only for a missing file. `initScheduler` then started with no history, and the next
save wrote a map holding only the new run, dropping every other task's record. MulmoTerminal's
state seed calls the same `loadState`.

## Decision

- Only a missing file is empty. That includes a file removed between the existence check and the
  read (`ENOENT` from the read).
- Any other read error rejects, naming the file, with the original error as `cause`.
- Content that is not valid JSON, not a JSON object, or has an entry that is not a task object
  rejects too. The user chose "refuse, like an I/O error" over "back it up and start empty": the
  file stays for a person to inspect, and scheduled tasks wait until it is fixed.
- The rules are a pure `parseStateFile` in `packages/scheduler/src/state-parse.ts`.

## Why no separate "loaded" gate in core

The issue proposed refusing to record a run until a load had succeeded. Since #3835 every state
update reads the file again under the lock before it saves, so an update can only save after a
successful read of the file it replaces. A failed read rejects the update (logged as "state
persistence failed"), and a read that succeeds later merges onto what the file holds. A gate would
only add a second rule that says the same thing.

## Versions

- `@receptron/task-scheduler` 2.0.0: `loadState` now rejects where it answered an empty map, which
  its documented contract promised.
- `@mulmoclaude/core` 7.13.0, peer range `^2.0.0`. Core stays on 7.x because published plugins
  carry a `^7` peer range on it.

## Not changed

- A host still on task-scheduler 1.x (MulmoTerminal's state seed today) keeps reading an
  unreadable file as empty until it upgrades.
- The scheduler does not retry starting: a host that logged the failure needs a restart once the
  file is fixed.

## Tests

- `test_state_parse.ts`: what is read and what is refused, each refusal by name.
- `test_state.ts`: corrupt JSON and a non-ENOENT read reject; ENOENT after the existence check is
  empty.
- Core adapter: the issue's repro (mode 000, 42 runs) keeps the file and recovers once readable;
  invalid JSON stops start-up and is left byte for byte; when only the read after start-up fails,
  by content or by permission, the run is refused and the history stays. The permission cases are
  skipped on Windows and as root, where mode bits do not stop a read.
