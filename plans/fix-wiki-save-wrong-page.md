# fix: a checkbox click can overwrite another wiki page (#3924)

## Cause

A click saved the text on screen under the name in the URL. The two can differ:

- The URL names the next page at once, but the previous text stays until the response arrives, or for good if it fails.
- The server finds pages by a similar name or title too. The name in the URL can be found as one file when read and as another when saved.
- A reload (after a failed save, or after a restore) could arrive late and put older text back.

## Change

- `loadedPage` in `View.vue` records the file whose text is on screen, as named by the server. It is null from the start of a navigation, or the end of a restore, until the text has arrived, and in a chat result until its current text has been read: the text kept in the chat is as old as the chat. A click saves to that file, or is undone when there is none.
- Every load makes a new `LoadedPage` object, and the save queue sends a save only while the object it was made from is still current. That replaces the queue's failure counter, which also dropped clicks on the next page.
- Leaving the view clears `loadedPage`, so a waiting save cannot overwrite an edit made after opening the page again.
- After a failed save the page is reloaded with `loadedPage` kept: clicks made meanwhile wait, and are dropped when the reload succeeds.
- A save also sends the text the edit was made from (`baseContent`), and the server refuses it with 409 when the file holds anything else. That covers every other way the page can change in between: a restore, an agent, another tab. The view then shows the error and the current text. The next save is made from the text the server returned, since the server adds date fields. That is the text it wrote, not the file read again, which could already hold someone else's change.
- A navigation cancels a reload still on its way. A restore on the wiki page loads the page the same way as a navigation.
- The server saves only to the file with exactly the given name, taken literally (`wikiPageExists`), not as a link. The wiki view is the only caller of that action.

## Not changed

- While the next page loads, the previous text stays on screen, and the History tab compares the new page's versions with it. Nothing is saved from that comparison, but it can mislead.
- The server compares and then writes, without a lock. A change landing between the two is still overwritten, as with every writer of wiki pages.
- A save carries the page twice, so the request limit is reached at half the page size. That is still far above what the file editor accepts.
- A click is also refused while loading another name of the same file.
- When the current text of a chat result cannot be read, its checkboxes stay read-only.

## Tests

- `test_loadedPage.ts`, `test_taskSaveQueue.ts`, `test_wikiSaveRoute.ts`.
- `e2e/tests/wiki-task-navigation.spec.ts` and a restore case in `wiki-history-ui.spec.ts`.
