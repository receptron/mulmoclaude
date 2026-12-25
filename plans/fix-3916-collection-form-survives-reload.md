# fix: a collection form is made anew when its collection reloads (#3916)

## Cause

`loadCollection` clears `collection` until the answer is there, and the record form is drawn only while there is one.
It also ran after an operation the user had started earlier, so a form opened in between was taken down and put up again
around the same draft: the field being typed in was gone, and the keyboard with it.

## Fix

Live updates already wait for an open form. The view's own reloads now follow the same rule, through the same code
(`useLiveCollectionRefresh`): with a form open the reload is held, and done in place once the form closes. With no form
open nothing changes.

It applies to every reload that follows an operation: a feed refresh or calendar sync, a calendar push, a record's
deletion, and a custom view's deletion. Saving closes the form first, so it reloads as before.

- An operation that ends after the view has moved to another collection no longer loads the old one into it.
- An error shown from an earlier attempt is cleared when an operation succeeds, also when the reload is held.

## Tests

- `e2e/tests/collection-form-survives-reload.spec.ts`: the very same field stays, with the keyboard, through a feed's
  first refresh, a calendar push and a deletion; the new records show once the form closes; with no form open a refresh
  reloads at once; an earlier error is gone once a held reload is done.
- The rule itself: `packages/mulmoclaude/test/plugins/collection/test_liveRefresh.ts`.

## Left out

- A custom view's deletion cannot end with a form open today: its dialog reports nothing once closed. It shares the rule
  so that it stays right.
