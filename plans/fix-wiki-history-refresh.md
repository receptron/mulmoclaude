# fix: the History tab does not show versions saved since the page was opened (#3927)

## Cause

The History tab stays mounted while it is hidden. It loaded its list when it was mounted, when the page changed and after a restore, but not when it was opened or when the page was saved.

## Change

- The list is loaded each time the tab is opened, which also covers versions saved by an agent or another tab.
- It is loaded again when a save from this view finishes while the tab is open. The server records the version before it answers.
- The list already shown stays until the new one arrives, so an opened version is not closed.
- The list is no longer requested for every page that is viewed, only when the tab is opened.

## Not changed

- A version saved elsewhere while the tab is open appears the next time the tab is opened.

## Tests

- Two cases in `e2e/tests/wiki-history-ui.spec.ts`.
