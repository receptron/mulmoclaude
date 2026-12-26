# No stored baseline without a Chat button (#3934)

## Problem

The document view stores the text the agent last saw in `localStorage` on every load. Only the Chat button reads it, and that button exists only when the host listens for `draft-message`. Any other host had each opened document copied into the browser's storage for nothing.

## Fix

- The rule moves out of `View.vue` into `seedBaseline.ts`, a pure function over the baseline store.
- Without a Chat button it returns no baseline and touches no storage.
- With one, nothing changes.

## Tests

`packages/plugins/markdown-plugin/test/test_seedBaseline.ts` covers both sides. `e2e/tests/markdown-chat-button.spec.ts` covers the button itself.
