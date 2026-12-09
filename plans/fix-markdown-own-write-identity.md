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
  `finally`. It is what `canReload` waits for. Nothing else moves it.
- `ownWrites.ts` (pure, unit-tested): the texts this View wrote. A text is
  recorded before the write is sent (its event may beat the response) and
  forgotten if the write fails. On a `fileVersion` change the View reads the
  file; if the text is one it wrote, the change is ours. A match forgets older
  writes, so the agent writing back an old text of ours is seen as remote.
- A remote verdict that arrives while one of our writes is still in flight is
  checked again once the writes settle: our write may land after the remote
  one, and then the file is ours again.
- Switching documents clears the remembered writes.

## Tests

- `test/test_ownWrites.ts`: claim / forget / older-write pruning / line endings / cap.
- `e2e/tests/markdown-remote-write.spec.ts`, using a new file-channel socket
  mock in `e2e/fixtures/present-document.ts`: a save whose event is lost does
  not hide the next remote write; Reload is enabled once the save finished;
  a remote write that our in-flight save then overwrites does not replace the
  saved text (`writeDelayMs` holds the save before it writes); the event of its
  own save leaves the editor open.
