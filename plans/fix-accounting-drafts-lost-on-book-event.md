# fix: accounting drafts lost when the book changes elsewhere (#3917)

A change to the open book (another tab, an agent) reaches the view as an event that bumps `version`, and every
component reads the book again. Two forms lost what was being typed.

## Causes

1. **An entry edited in place** (`JournalList.vue`). The form is in a row of the journal table, and the table was
   replaced by "loading" during every refetch, so the form was unmounted and mounted again from the saved entry.
   The row was already pinned against dropping out of the list, but that does not help once the table is gone. A
   change of the account or date filter did the same.
2. **Opening balances** (`OpeningBalancesForm.vue`). Each refetch replaced the rows and the date with the saved ones.

## Fix

1. **Journal.** While an entry is edited the table stays, through loading and through a failed refetch (the error shows
   above it). With no edit under way nothing changes. Because the form now stays:
   - Update builds the replacement entry before it voids the original, so nothing typed or changed in between gets in;
   - the field being typed in keeps the keyboard when the row moves to the top;
   - Update is off, with a sentence saying why, once a refresh of the journal reports that the original was voided
     elsewhere. It is also off while the journal or the chart of accounts is being read again, after
     that failed, and while a line of the original is on an account the page does not know: the form leaves such a line
     out, so the replacement would be only a part of the entry;
   - both requests of one Update go to the project and book it was pressed in;
   - a book that loses its opening asks for one only after the form is closed.
2. **Opening balances.** The form remembers what it last read from the book. When what is on screen differs from that,
   a refetch leaves it alone; when it does not (also after undoing, or when the file caught up with the draft), the form
   follows the book.
   - An opening changed elsewhere during a draft is announced, also when its date is the same.
   - Nothing can be typed or saved until the opening has been read once. After a failed read the draft stays, and
     saving waits until a retry succeeds. Saving also waits while the opening is being read again.
   - Saving waits for the chart of accounts in the same way, for the same reason: a line on an unknown account is not
     shown and would be lost.
   - Another book starts a new form.
3. **View.** Out-of-date answers about the books, the accounts and the opening are dropped; a late "no opening" used to send the
   user from the journal to the opening tab. A failed read of the list of books shows its error above the open book
   instead of taking the book away. Neither the accounts nor the opening status of one book are ever used for
   another. A chart of accounts that cannot be read is said above the book, with a retry. A view pointed at another
   project starts over: the same book id can exist in both. The plugin supports that; MulmoClaude and MulmoTerminal
   give every card its own view today.

The new-entry form is above the table and never had the problem.

## Tests

- `e2e/tests/accounting-drafts.spec.ts` publishes book events through the mocked socket (`mockPubSubPublisher`), and
  holds or fails single requests.
- `packages/plugins/accounting-plugin/test/test_openingDraft.ts` covers when two states of the form count as the same.

## Left out

- The server accepts voiding an entry that is already void. The form no longer asks for it once the page knows, but two
  clients at the same moment, or an agent, still can.
- An account deactivated elsewhere disappears from both forms together with the amount typed for it, and is not saved.
- Book settings and an account whose type changes elsewhere still lose what is being typed.
