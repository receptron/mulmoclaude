# feat: repeat a collection record on a weekday of the month (#3819)

## Problem

`spawn.every` can advance by days / weeks / months / years and anchor a monthly
repeat to a day of the month, but cannot express "the first and third Friday"
or "the last Friday". Users fall back to "every two weeks", which drifts by a
week whenever a month has five of that weekday.

## Design

Two optional keys on the literal `every` arm (`EveryLiteralZ`), month / year
units only:

- `weekOfMonth`: non-empty list of `1`–`5` or `-1` (last). `[1, 3]` = first and
  third; `[-1]` = last.
- `weekday`: `sun` … `sat`. Omitted ⇒ the weekday of the source record's own
  trigger date, so one rule serves a Thursday chore and a Friday chore alike.

Validation (refines on `EveryLiteralZ`): `weekOfMonth` needs unit `month` or
`year`; it excludes `dayOfMonth`; `weekday` needs `weekOfMonth`.

Advance (`nextWeekdayOfMonth`, pure, `server/weekdayOfMonth.ts`):

1. The next matching day later in the source's own month, if any.
2. Otherwise the first matching day of the month `interval` months on
   (`interval × 12` for `year`), stepping again while a month has no match.

Like the day-of-month anchor, the rule — not the previous date — decides, so
a record that already drifted (e.g. on a fifth Thursday) lands back on the
rule's next date.

A week that a month lacks (a fifth Friday) is **skipped**, as in RFC 5545 —
not moved to the last Friday. The search is bounded; exhausting it returns
null and the spawn is skipped with a warning, like the other null causes.

`CivilDate` / `daysInMonth` move verbatim from `spawn.ts` to `civilDate.ts`
so the new module can use them without an import cycle; both stay exported
from `@mulmoclaude/core/collection/server`.

## Out of scope

- Several weekdays in one rule (`BYDAY=MO,WE`): not asked for.
- UI for building the rule: schemas are written by the agent from the guide.

## Verification

- Unit tests for the issue's expected dates (Dec 18 2026 → Jan 1 2027,
  Jan 15 2027 → Feb 5 2027, last Friday Jan 29 2027 → Feb 26 2027), skip of
  a missing fifth week, drift recovery, `interval`, `year`, explicit `weekday`.
- Discovery tests for each validation refine.
- `collection-skills.md` documents the keys; `@mulmoclaude/core` bumped.
