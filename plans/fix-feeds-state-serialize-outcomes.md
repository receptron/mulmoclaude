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
  collection's state as one step, one update at a time per state FILE, in the order asked. An update
  that throws rejects its caller and skips the state write; anything it already did (a bell published)
  stays done, since the notifier persists separately. It does not stop the next update. Not reentrant.
- The queue is the existing `withKeyedLock`, moved from `google/calendarLock.ts` to `utils/keyedLock.ts`
  so feeds does not import from google. `@mulmoclaude/core/google` still exports it.
- `refreshViaAgent`'s dispatch stamp and `recordOutcome` go through it. The bell is published inside
  the update, so the second outcome sees the first one's `failureBellId` and does not raise another.
- The stamp's time is taken at launch, before the queue: it may wait behind another run's outcome,
  and the due check counts from the launch.

## Scope

- Keyed by the state file, so the feed queue never orders one collection behind another. The notifier's
  own write loop and the scheduler's one-by-one walk still order work across collections, as before.
- In-process only. Two servers on one workspace are not serialized against each other, as before.
- `refreshOne` for a DECLARATIVE feed is left as it is: it reads the state before a network fetch and
  writes after it, so putting it in the queue would hold the collection's updates across the fetch.
  Declarative feeds have no completion hook, so the race in the report does not reach them.

## Tests

- `test_agentIngest.ts`: two failures ending together count 2 and leave one bell, the one the state
  names; an outcome and a new dispatch's stamp ending together keep both, and the stamp is the launch
  time. `raceAgainstHeldWrite` holds the first operation's state write, asserts it was reached, and
  only then starts the second, so the second reads before the first lands unless something orders
  them. When the test names a readiness point for the second (the stamp test: its worker launched),
  the window starts there, so the launch-time assertion does not depend on disk speed. It then gives the second up to a fixed window to reach its own write before releasing. A
  correct queue never lets it arrive, so the window cannot fail a correct build; it only bounds how
  long a broken one gets to show itself.
- `test_updateFeedState.ts`: order and read-after-write within one collection; no waiting across
  collections, nor across a same-named collection in another workspace; a failed update rejects, writes
  nothing and does not block the next; a queue that has emptied runs the next update. Map cleanup is
  covered by `withKeyedLock`'s own tests (`test_calendarCollectionSync.ts`).
- Mutations, each red: no queue; one key for every file; keying by slug only; a failure blocking the
  queue; a failed update writing the state it read; the outcome bypassing the queue; the stamp bypassing
  the queue; the stamp's time taken inside the queue.

## Release

`@mulmoclaude/core` is published separately (`/publish`), and MulmoTerminal takes it with a version
bump that closes #4056 there.
