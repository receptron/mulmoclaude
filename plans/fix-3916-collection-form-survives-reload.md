# fix: a collection form is made anew when its collection reloads (#3916)

## Cause

`loadCollection` clears `collection` until the answer is there, and the record form is drawn only while there is one.
It also ran after an operation the user had started earlier, so a form opened in between was taken down and put up again
around the same draft: the field being typed in was gone, and the keyboard with it.

## Fix

Live updates already wait for an open form. The view's own reloads now follow the same rule, through the same code
(`useHeldRefetch`): with a form open the reload is held, and done once the form closes. With no form open nothing changes.

It applies to every reload that follows an operation: a feed refresh or calendar sync, a calendar push, a record's
deletion, and a custom view's deletion.

- A held reload is the full one, only later. An in-place refresh was tried first, and left out one after another of the
  things the full one does. Afterwards the record and the calendar day the form was opened from are open again.
- A full reload opens its record after the linked collections are read, when the view has been usable for a while. It now
  leaves alone what was opened or closed since its read began, and follows an address that has changed since then. A record
  that is open when the answer comes in shows the new contents, or closes if it is gone.
- What is to be opened is kept once for the view, not per load. A load that starts before another is done takes it over,
  the newest one opens it, and an address that asks for another record meanwhile replaces it.
- Opening the record before the linked collections are read was tried: it let the user into a form before the linked records
  were there, and the form changes shape when they arrive.
- A save reads everything itself, so it drops a held reload.
- The error of a failed request waits for the form too. It takes the place of the whole view, and a form in the calendar's day popup
  is part of that view. It shows whether the form is saved or cancelled.
- A refresh that starts an agent leaves for its chat only when no form is open; otherwise the note says it has started.
- A save that ends after its form was closed or replaced leaves alone what is open by then: another form, or a record. It
  uses the same full reload as a held one, since a read in place says nothing when it fails. If the save itself
  failed, that shows once no form is open.
- Failures wait in a list until they are shown, so that a later one, or the read after a save, does not hide an earlier one.
- A draft belongs to its collection: moving to another one closes it. What an operation, a save or a load brings after the
  move is ignored. (MulmoTerminal keeps one view and changes its collection.)

## Tests

- `e2e/tests/collection-form-survives-reload.spec.ts`: the above in a browser, except the move to another collection and the
  deletion of a custom view.
- `test_useLiveCollectionRefresh.ts`: which reload runs, for which collection, and when. `test_liveRefresh.ts`: the rule.

## Left out

These were there before and need their own change:

- a chat action started on a record or collection still leaves for its chat when a form was opened meanwhile;
- saving a form for a record that was deleted or rewritten meanwhile writes the whole record back;
- a form opened before the linked records are there changes shape when they arrive: a text field becomes a list, and a
  field that depends on them can appear or go;
- two reads of one collection under way together: the older answer can come last and win;
- text typed in the chat boxes of a collection or record is lost on a reload;
- closing the view settings during a deletion loses the news of it, so the deleted view stays in the list.
