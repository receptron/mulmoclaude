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

1. While an entry is edited the table stays, through loading and through a failed refetch (the error shows above it).
   With no edit under way nothing changes.
2. A refetch leaves the rows and the date alone once something has been typed. It still updates the note that an
   opening is on file and will be replaced, so an opening saved elsewhere is announced. What is typed before the
   book's first load is still replaced: saving it would replace an opening the user had not been shown. A change of
   book starts afresh.

The new-entry form is above the table and never had the problem.

## Tests

`e2e/tests/accounting-drafts.spec.ts` publishes a book event through the mocked socket (`mockPubSubPublisher`), in both
directions: typed text stays, untouched opening balances follow the change, what is typed before the saved opening
arrives gives way to it, and a draft does not cross books.

## Left out

- The server accepts voiding an entry that is already void. Saving an edit of an entry that was voided elsewhere in the
  meantime voids it again. That was possible before this change too.
