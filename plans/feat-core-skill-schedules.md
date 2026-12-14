# feat: skill schedules in @mulmoclaude/core (#3831)

MulmoTerminal is adding skill schedules (receptron/mulmoterminal#4015). For the two hosts to agree on
what a SKILL.md asks for, the reading of the file moves into core, and so do registration and a claim
that stops both hosts from running the same window.

## What moves into `@mulmoclaude/core/scheduler`

- `skill-schedule.ts` (pure): `parseSkillSchedule` and `readSkillScheduleMeta`.
  - `parseSkillSchedule` is copied verbatim from `parser.ts`'s `parseScheduleValue`. It was proved
    identical by running the old and new versions side by side over generated inputs.
  - `readSkillScheduleMeta` reads `schedule:`, `roleId:`, and the new `agent:`.
- `skill-claim.ts`: `claimScheduledWindow` is an exclusive create of
  `config/scheduler/claims/<taskId>/<windowMs>`. Only the creator runs that window. Claims older
  than the retention window are pruned.
- `skill-scheduler.ts`: `createSkillScheduler` handles refresh (serialised), list, and runNow, built
  on the pure `planSkillTasks`.
  - The host supplies the skills (`listSources`), the agents it can start (`canRunAgent`) and the
    dispatch.

## MulmoClaude

- `skills/scheduler.ts` keeps its exported surface. It now supplies discovery (plugins excluded),
  `canRunAgent = claude only`, and `fireScheduledChat`.
- **`agent:` naming anything other than claude is not registered here.** So MulmoClaude never takes
  a window it would then run with the wrong agent.
- A scheduled tick now claims its window in the workspace first. Manual runs ("Run now") do not
  claim.
- Task ids are unchanged (`skill.<name>`), so saved state and history carry over.

## Not here

- `tasks.json` user tasks: receptron/mulmoterminal#4022.
- Catch-up: missed windows stay unrun.
