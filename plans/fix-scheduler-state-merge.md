# Scheduler run state: merge under a lock instead of overwriting (#3835)

MulmoClaude and MulmoTerminal on one workspace share
`config/scheduler/state.json`. Each host loads the whole map at boot and saves
the whole in-memory map after every run, so the host that saves last drops the
other's latest records (last run, counts, last result). Window claims are not
affected; only the run history is.

## Decision

Lock plus read-merge-write on the existing file (chosen over one file per task):
the on-disk format does not change, so a host on an older core still reads and
writes the same file.

## Change

- **Core: `withFileLock`** (`packages/core/src/utils/fileLock.ts`). The
  cross-process lock from `google/calendarStateLock.ts`, with the logger and
  the name in its messages injected. The calendar lock becomes a thin wrapper
  that passes its own, so its behaviour, its messages and its public exports
  are unchanged.
- **Core: the scheduler adapter merges.** Every state update takes the lock,
  re-reads `state.json`, lays it over the in-memory map (the file wins for every
  task it has), applies the update to that task's entry as just read, writes the
  result, and keeps it as the in-memory map. Counters (`totalRuns`,
  `consecutiveFailures`) are computed from the entry just read, so runs by
  both hosts add up.
- **Rules in `scheduler/state-merge.ts`** (pure): the file wins for every task
  it holds and memory fills the rest. A late run increments only `totalRuns`,
  leaving the cursor, result and next time alone, or the next startup would see
  later windows as missed; an older catch-up skip changes nothing.
- **Persistence is best effort.** An update whose save failed is logged and
  dropped, never kept or replayed: memory takes an update only after its save
  succeeds. Carrying failed updates was tried and drew three rounds of findings
  (stale history replayed over a newer run from the other host).
- **Updates from one process are queued**, so two of them never interleave.
- **No lock through a link.** The lock reads, ages and may unlink its file, so
  it is used only when `config` and `config/scheduler` are plain directories and
  the lock, if present, is a regular file (any error checking it but "not
  there" counts as not regular). Otherwise the update runs unlocked, as
  before this change.

## Not changed

- A host on an older core still writes the whole map, and can still drop a
  newer host's record until it upgrades.
- An unreadable state file still loads as empty (#3833). The merge keeps the
  in-memory entries in that case rather than writing only the new one.
- The lock fails open after its wait, as the calendar lock does.

## Tests

- The calendar lock spec runs unchanged against the wrapper.
- Adapter: two adapters' writes in turn on one file keep both tasks; counts
  read from the file add up across hosts; an unreadable file does not wipe the
  in-memory entries.
