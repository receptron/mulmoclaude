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
- the text loaded after a **remote** write, but only when nothing saved here is unsent. The
  writer of a remote write is unknown (the agent, or the user in another pane), so moving the
  baseline over unsent edits would drop them; instead the remote change rides along in the diff.

The user's own saves (Apply, ⌘S, auto save, task toggles) do not move it, so several saves
between two Chat presses all reach the agent. A manual Reload or a remount does not move it
either: the stored baseline wins, so nothing saved-but-unsent is lost (an agent edit made while
the card was unmounted shows up in the diff instead).

A diff whose edit search would exceed a fixed budget (`MAX_DIFF_EDIT_LENGTH`) is replaced by the
full new text under a different lead line, so a rewrite never blocks the UI thread.

The baseline is kept per document (result uuid + path) in `localStorage`, so a remount or a
page reload does not lose it. Storage is bounded by entry count and total size; a refused write
evicts the oldest entries until it fits, and if nothing makes room the stale entry for that
document is removed rather than left behind. Storage is read first, so another tab's newer
baseline wins; a page-scoped in-memory copy serves when storage is missing or refuses.

## Saving

Pressing Chat waits for a task-checkbox write still in flight, saves unsaved edits (through
the write queue), and drafts only after the save succeeded, while the card is still mounted and
showing the same document — otherwise the agent is told about text that is not on disk, or the
draft lands in another conversation. The button is disabled while the buffer equals the
baseline, while the baseline belongs to another document, and after a failed load.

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
