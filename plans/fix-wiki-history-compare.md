# fix: the History tab can compare a version with another page's text (#3926)

## Cause

The History tab got the slug from the URL together with the text on screen. The text can belong to another page: while the next page loads, after it failed to load, or when the server answered with a page of a similar name.

## Change

- `currentTextOf` (new, pure) passes the text on screen only when `loadedPage` names the same page as the URL, and null otherwise.
- With null, "Compare with current" says that the current version is not loaded and shows the whole saved version, in all eight languages. The difference appears once the page has loaded.
- The names must match exactly. `Alpha` and `alpha` can be two files with two histories.

## Not changed

- Restore and "Compare with previous" stay available without the current text. They are how a deleted page is brought back.
- When a link spells the page in another case than its file, the comparison with the current text is not offered, even where file names ignore case.

## Tests

- `test_currentPage.ts`, and a case in `e2e/tests/wiki-history-ui.spec.ts`.
