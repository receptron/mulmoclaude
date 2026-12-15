# fix: serialize a collection's feed-state updates (agent ingest)

Reported in receptron/mulmoterminal#4056 (found while reviewing that host's binding of the feeds worker).

## The defect

`recordOutcome` (the completion hook of a hidden agent-ingest refresh) reads a collection's state,
derives the next one (`onWorkerError` / `onWorkerSuccess`, which may publish or clear a bell) and writes
it back. Nothing ordered those steps against another outcome, or against a new dispatch's
`lastFetchedAt` stamp, for the same collection. Two refreshes of one collection can be outstanding at
once, because a refresh is due by DISPATCH time. When two end together, both read the same state:
the failure count goes up by one instead of two and two bells are raised, only one of which the state
remembers (so a later success clears one and leaves the other). A stamp and an outcome landing
together lose one or the other.

Reproduced by the new tests in `test/feeds/test_agentIngest.ts`, which fail on the code before this
change (count 1 instead of 2; the stamp overwritten).

## The change

- `updateFeedState(workspaceRoot, target, update)` in `feeds/server/state.ts`: read, change and write a
  collection's state as one step, one update at a time per state FILE, in the order asked. A failed
  update rejects its caller, writes nothing, and does not stop the next. The queue entry is dropped
  once its last update ends.
- `refreshViaAgent`'s dispatch stamp and `recordOutcome` go through it. The bell is published inside
  the update, so the second outcome sees the first one's `failureBellId` and does not raise another.

## Scope

- Keyed by the state file, so one collection never waits on another.
- In-process only. Two servers on one workspace are not serialized against each other, as before.
- `refreshOne` for a DECLARATIVE feed is left as it is: it reads the state before a network fetch and
  writes after it, so putting it in the queue would hold the collection's updates across the fetch.
  Declarative feeds have no completion hook, so the race in the report does not reach them.

## Tests

- `test_agentIngest.ts`: two failures ending together count 2 and leave one bell, the one the state
  names; an outcome and a new dispatch's stamp ending together keep both. The test holds the first
  state write until the second has had every chance to read, so the overlap does not depend on timing.
- `test_updateFeedState.ts`: order and read-after-write within one collection; no waiting across
  collections; a failed update rejects, writes nothing and does not block the next; a queue that has
  emptied runs the next update.
- Mutations, each red: no queue; a failure blocking the queue; one queue for every file; the outcome
  bypassing the queue; the stamp bypassing the queue.

## Release

`@mulmoclaude/core` is published separately (`/publish`), and MulmoTerminal takes it with a version
bump that closes #4056 there.
