# e2e calendar specs fail across a month boundary (#3961)

- `e2e/fixtures/clock.ts` holds one fixed date and sets the page's clock to it. Timers keep running.
- The five specs that computed "this month" or "today" take their dates from it.
- A mocked view token's expiry counts from the fixed date too. Counted from the real time it would be months ahead of the page, past what `setTimeout` can hold, and the renewal would fire at once.
