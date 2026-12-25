# fix: New book and Add feed do not answer Escape (#3918)

## Cause

`NewBookForm.vue` handled no Escape, and `FeedsView.vue` only on its address field. Neither wrapper was a `role="dialog"`,
which is what a host with its own Escape goes by.

## Fix

Both wrappers are dialogs now, as in the other dialogs of these plugins, and Escape on them cancels. They can take the
keyboard (`tabindex="-1"`), because a click on their text would otherwise move it out of the dialog.

- New book for the very first book fills the page and has no cancel, so it is neither a dialog nor closed by Escape.
- In the dialog, Create is no longer `disabled` while the book is being created: that put the keyboard outside the dialog.
- New book holds a typed name, so an Escape that ends an IME conversion does not close it.

## Left out

- Tab can leave these dialogs for the page behind them, as it can in most dialogs of these plugins.
- The dialogs that already close on Escape do so during an IME conversion too.
- Dialogs of the app itself without Escape (Settings, adding a skill repository, restoring a wiki version).

## Tests

`e2e/tests/feeds-add-dialog.spec.ts` and the New book cases in `e2e/tests/accounting-flow.spec.ts`.
