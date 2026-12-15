# fix: skill-scheduler follow-ups from the #3832 review (#3834)

## Items

1. **Description read twice.** `readSkillSource` (host, `packages/mulmoclaude/server/workspace/skills/scheduler.ts`)
   took the description from discovery's read and the schedule from its own later read. It now parses
   the description from the same text the schedule comes from. A file that has stopped being a skill
   between the two reads (no `description:`) is treated as gone, as discovery would treat it.
   MulmoTerminal is not affected: its `listSources` hands over sources it already holds.
2. **Diagnostic built before it is shortened.** `describeValue` (core `skill-schedule.ts`) now goes through
   `boundedJson` (`packages/core/src/scheduler/bounded-json.ts`), which writes JSON only up to the display
   length. A YAML alias tree whose expansion is exponential costs the budget, not its expanded size.
3. **Retry test.** The host test for "read error, then retry" now changes the interval between the
   attempts and asserts the new interval is registered.
4. **`DEADLOCK_TIMEOUT_MS` comment** now says the timeout catches a dispatch that never settles only while
   the event loop still turns.

## Behaviour of `boundedJson`

- For plain data (what the FAILSAFE YAML loader builds) its output equals `JSON.stringify(value)?.slice(0, n)`.
  `test_bounded_json.ts` checks that against JSON.stringify on generated values, with a printed seed
  (`BOUNDED_JSON_SEED` to replay).
- One intended difference: a cycle is reported (throw → `[list]` / `[structure]`) only when it is reached
  before the budget is spent. A cyclic value whose first 200 characters fit before the cycle now shows
  those characters instead of the fallback.
