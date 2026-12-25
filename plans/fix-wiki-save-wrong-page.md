# fix: a checkbox click can overwrite another wiki page (#3924)

## Cause

A click saved the text on screen under the name in the URL. The two can differ:

- The URL names the next page at once, but the previous text stays until the response arrives, or for good if it fails.
- The server finds pages by a similar name or title too. The name in the URL can be found as one file when read and as another when saved.
- A reload (after a failed save, or after a restore) could arrive late and put older text back.

## Change

- `loadedPage` in `View.vue` records the file whose text is on screen, as named by the server. It is null from the start of a navigation or a restore until the text has arrived. A click saves to that file, or is undone when there is none.
- Every load makes a new `LoadedPage` object, and the save queue sends a save only while the object it was made from is still current. That replaces the queue's failure counter, which also dropped clicks on the next page.
- A navigation cancels a reload still on its way. A restore on the wiki page loads the page the same way as a navigation.
- The server saves only to the file with exactly the given name. The wiki view is the only caller of that action.

## Not changed

- While the next page loads, the previous text stays on screen, and the History tab compares the new page's versions with it. Nothing is saved from that comparison, but it can mislead.
- A click is also refused while loading another name of the same file.

## Tests

- `test_loadedPage.ts`, `test_taskSaveQueue.ts`, `test_wikiSaveRoute.ts`.
- `e2e/tests/wiki-task-navigation.spec.ts` and a restore case in `wiki-history-ui.spec.ts`.
