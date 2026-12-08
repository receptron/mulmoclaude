# feat: "Chat" button — hand the agent what changed in a presented document (#3796, part 2)

## Scope

Part 2 of #3796 (part 1, the editor, is #3797). The non-Marp presentDocument card gets a
**Chat** button that puts a diff of the user's edits into the chat composer as an editable
draft. It is not sent: the user adds an instruction ("carry on the same way") and sends.

Not in this PR: the Marp branch (same reason as part 1), and MulmoTerminal's host side
(it renders this View too; until it passes the handler the button stays hidden there).

## What is sent

The difference between **the version the agent last saw** and the current buffer, as a
unified diff in a fenced `diff` block, under one line naming the file.

"Last saw" = the text the card loaded when the document was presented, replaced by:

- the text drafted by the previous Chat press (the agent got that diff);
- the text loaded after a **remote** write (the agent, or another writer, changed the file).

The user's own saves (Apply, ⌘S, auto save, task toggles) do not move it, so several saves
between two Chat presses all reach the agent. A manual Reload does not move it either.

The baseline is kept per document (result uuid + path) in `localStorage`, so a remount or a
page reload does not lose it. Oldest entries are pruned past a fixed count; if storage
throws, an in-memory copy keeps the current page working.

## Saving

Pressing Chat with unsaved edits saves first (through the write queue) and drafts only
after the save succeeded — otherwise the agent is told about text that is not on disk.
The button is disabled while the buffer equals the baseline.

## Host wiring (MulmoClaude)

The View takes an optional `onDraftMessage(text)` prop (the parent writes
`@draft-message`). Declaring it as a prop lets the View hide the button in a host that
does not listen. `App.vue` appends the draft to the current session's composer (after
what the user already typed, separated by a blank line), and focuses it. `StackView`
forwards the event from stacked cards.

The protocol's `sendTextMessage` sends immediately, so it is not used. A draft capability
belongs in `gui-chat-protocol` eventually; that is a follow-up across three repos.

## Pure pieces (unit-tested)

- `chatDraft.ts`: LF-normalised diff → message, `null` when nothing changed, a fence longer
  than any backtick run in the diff.
- `chatBaseline.ts`: the store over an injected `Storage`, pruning, the in-memory fallback.
- `composerDraft.ts` (host): appending a draft to what is already in the composer.

## Tests

Unit tests for the three pure modules; e2e: Chat drafts the diff into the composer and
does not send; edits saved between two presses all arrive; a second press sends only what
changed since the first; Chat saves unsaved edits first.
