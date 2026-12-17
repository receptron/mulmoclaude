# fix: capture the CLI's close when it is spawned (#3878)

`runClaudeAgent` attached its `close` listener inside `readAgentEvents`, after the spawn wait and after `sendUserTurn`, which awaits `buildUserMessageLine` (attachment conversion). `close` fires once, so a CLI that exited in that window left `await closed` waiting for ever.

- `closeOf(proc)` is taken right after `spawnClaude` returns, before anything is awaited, and handed to `readAgentEvents`.
- Chosen over the issue's first idea (convert attachments before spawning): that shortens the window but leaves one between the spawn event and the reader. Capturing at spawn removes it, and leaves attachment conversion where it is.
- Test: a fake CLI that emits `spawn` and `close` together ends the turn with an error event; moving the capture back into the reader times the test out.
