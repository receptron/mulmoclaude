# fix: a checkbox click can overwrite another wiki page (#3924)

## Cause

The URL names the next page at once, but the view keeps the previous page's text until the response arrives, or for good if it fails. A checkbox click saved that text under `currentSlug()`, which already named the next page.

The reload after a failed save had the same gap: its response was applied even if another page had been opened meanwhile.

## Change

- `View.vue` records in `contentSlug` which page `content` was read from, in every place that sets it for a page.
- `editablePage` (new, pure) allows a save only in the live page view and only when `contentSlug` is the current page. Otherwise the checkbox flips back and nothing is sent.
- The reload ignores its response when the page to show is no longer the one it asked for.

## Not changed

- While the next page loads, the previous text stays on screen.
- A page-edit result in chat is not affected: the view is mounted again for each result.

## Tests

- `test_editablePage.ts`.
- `e2e/tests/wiki-task-navigation.spec.ts`: clicks while the next page is loading and after it failed, and a late reload.
