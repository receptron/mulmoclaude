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
     elsewhere. It is also off while the journal is being read again, after that failed, and while a line
     with an amount has no usable account: the form leaves such a line out, so the replacement would be only a part of
     the entry. A line keeps its account while a chart of accounts arrives without it, and loses it only when the
     account is deactivated;
   - both requests of one Update go to the project and book it was pressed in;
   - a book that loses its opening asks for one only after the form is closed.
2. **Opening balances.** The form remembers what it last read from the book. When what is on screen differs from that,
   a refetch leaves it alone; when it does not (also after undoing, or when the file caught up with the draft), the form
   follows the book.
   - An opening changed elsewhere during a draft is announced, also when its date is the same.
   - Nothing can be typed or saved until the opening has been read once. After a failed read the draft stays, and
     saving waits until a retry succeeds. Saving also waits while the opening is being read again.
   - What is saved is what is on screen. An account that is not offered any more (deactivated, or of another type) keeps
     its row while it has an amount, typed or on file. Saving is off while an amount is on an account that is not in the
     chart yet: it has no row and would be lost.
   - While a field is being typed in, nothing is decided: 9 may be on its way to 95. `reconcileDraft` holds the rule.
   - Several lines on one account are shown and compared as their sum.
   - Another book starts a new form.
   - A save unlocks the other tabs by itself, also when the opening cannot be read back afterwards.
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
- `packages/plugins/accounting-plugin/test/test_openingDraft.ts` covers when two states of the form count as the same,
  and when the form is filled, settled or left alone.

## Left out

- The server accepts voiding an entry that is already void. The form no longer asks for it once the page knows, but two
  clients at the same moment, or an agent, still can.
- In the same way, an opening saved in the moment before the page hears of another one replaces that one. Only the server
  can refuse it, by being told which opening the save is meant to replace.
- In the entry form, an account deactivated elsewhere is cleared from its line. The amount stays, and Update waits until
  the line has an account again; a new entry can be posted without that line.
- Book settings and an account whose type changes elsewhere still lose what is being typed.
