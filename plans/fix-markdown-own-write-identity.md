# fix: presentDocument tells its own saves apart by text, not by event count (#3802)

## Problem

`markdown-plugin` `View.vue` counted its own saves in `pendingSelfSaves` and
treated the next `fileVersion` change as "ours" while the count was above zero.
Only a change event brought the count back down. The pub/sub socket has no
replay buffer (`usePubSub.ts`, #1915), so a save made while the socket is down
or reconnecting never gets its event. The count then stays up, and:

1. the next real remote write (the agent editing the file) is swallowed, so the
   card keeps the old text and the Chat baseline does not move;
2. **Reload from disk** stays disabled (`canReload` required a zero count).

## Fix (plugin only, no host contract change)

- `writesInFlight`: a count each write raises before `saveDoc` and lowers in
  `finally`. It is what `canReload` waits for. A document switch resets it,
  and writes started before the switch no longer lower it.
- `ownWrites.ts` (pure, unit-tested): the texts this View wrote. A text is
  recorded before the write is sent (its event may beat the response),
  settled when the write lands, and forgotten if it fails. On a `fileVersion`
  change the View reads the file; if the text is one it wrote, the change is
  ours. A match forgets the SETTLED writes older than it — a write still in
  flight can land after a newer one, so it stays claimable.
- The read is scoped: work started before a document switch is discarded
  (`tracking.generation`).
- A remote verdict is not acted on while one of our writes is in flight; it is
  checked again once the writes settle. If a write landed while the file was
  being read, the text read is out of date and the file is read again.
- An unreadable file is not a remote write: the editor and its draft stay, and
  with nothing unsaved a refetch shows the error.
- Adopting a remote write forgets every remembered write, so the agent writing
  back an earlier text of ours is shown.

## Tests

- `test/test_ownWrites.ts`: claim / forget / settle / older-write pruning /
  pending writes kept / line endings / cap.
- `e2e/tests/markdown-remote-write.spec.ts`, with a file-channel socket mock
  and a `loadDoc` counter in `e2e/fixtures/present-document.ts`: a lost event
  does not hide the next remote write; Reload is enabled once the save
  finished; its own save's event leaves the editor open; an unreadable file
  keeps the draft; a remote write our in-flight save overwrites; a read our
  save lands in the middle of; the agent writing back our earlier text. Each
  test waits for the reads it expects and checks no refetch followed.
- Not covered by a test: the document-switch scoping (the fixture serves one
  document).
