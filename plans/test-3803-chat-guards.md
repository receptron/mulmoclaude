# test: cover the Chat button's unmount guard and its wait for a task-checkbox write — #3803

Two guards from #3798 had no test that fails when they are removed.

## Cases (`e2e/tests/markdown-chat-button.spec.ts`)

1. **Waits for a task checkbox's write.** The save is held in flight (`saveDelayMs`). The test toggles a checkbox in
   the rendered view and presses Chat. While the write has not been answered, the composer must stay empty. Once it
   lands, the draft shows `- [x] Buy milk`. The composer is read before the answered count, so an empty composer is
   only required when the write had not landed yet.
2. **Drops the draft on a session switch.** The test types, presses Chat with the save held, and switches to another
   session from the sidebar (no page reload, so the pending save survives). Once the save is answered and the page
   has rendered, that session's composer must be empty. The composer is per session (`useChatDrafts`), so without
   the guard the draft would land there.

## Fixture (`e2e/fixtures/present-document.ts`)

- A second session (`OTHER_SESSION_ID`) with no document, listed in the sidebar; `switchToOtherSession` clicks it.
- `savesAnswered` counts `saveDoc` replies sent, next to `saves` (requests received).

## Verified

Removing `await taskPersistChain` turns case 1 red, and removing `!viewMounted` turns case 2 red. The existing
chat, source-editor and bookmark specs still pass with the fixture change.
