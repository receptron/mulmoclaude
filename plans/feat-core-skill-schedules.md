# feat: skill schedules in @mulmoclaude/core (#3831)

MulmoTerminal is adding skill schedules (receptron/mulmoterminal#4015). For the two hosts to agree on
what a SKILL.md asks for, the reading of the file moves into core, and so do registration and a claim
that stops both hosts from running the same window.

## What moves into `@mulmoclaude/core/scheduler`

- `skill-schedule.ts` (pure): `parseSkillSchedule` and `readSkillScheduleMeta`.
  - `parseSkillSchedule` behaves as `parser.ts`'s `parseScheduleValue` did, checked by running the
    old and new versions side by side over generated inputs. One deliberate difference: an interval
    with so many digits that it multiplies to Infinity is now refused (it never fired).
  - `readSkillScheduleMeta` reads `schedule:`, `roleId:`, and the new `agent:`. An `agent:` that is
    a list or a map is refused, not read as blank.
- `skill-claim.ts`: `claimScheduledWindow` is an exclusive create of
  `config/scheduler/claims/<digest of taskId>/<windowMs>`. Only the creator runs that window.
  - The directory is a digest because a task id is free text (`..`, a long name, a Windows reserved
    name).
  - The directories are made top down, each checked before the next, so a link anywhere from
    `config` down is refused before anything is created through it. A prune skips a linked tree and
    removes regular files only.
  - Claims older than the retention window are pruned, at most once a day per task.
- `skill-scheduler.ts`: `createSkillScheduler` handles refresh, clear, list, and runNow, built on the
  pure `planSkillTasks`.
  - The first source of an id decides it, before agent eligibility, so a host's agents never change
    which skill owns an id.
  - A refresh reads and plans first, then waits out any claim in progress and swaps synchronously.
    A read that rejects keeps the old set. That covers only failures the host's `listSources`
    reports: a reader that turns an error into "no skill" unregisters that skill.
  - A tick looks its task up when it runs, so a definition picked before a refresh never runs the
    skill as it was. If the skill is gone or no longer eligible, or its schedule changed since the
    tick picked it, the tick does nothing: a new schedule waits for its own window. Otherwise the
    tick runs the CURRENT definition (its agent, role and description).
  - `dispatch` must resolve once the chat has started, not when it ends: the tick waits for it,
    and the task manager runs no other tick meanwhile.
  - The host supplies the skills (`listSources`), the agents it can start (`canRunAgent`) and the
    dispatch.

## MulmoClaude

- `skills/scheduler.ts` keeps its exported surface. It now supplies discovery (plugins excluded),
  `canRunAgent = claude only`, and `fireScheduledChat`.
- Its second read of each SKILL.md treats only a missing file as absence; any other failure
  rejects the whole read, so the core keeps what is registered. Discovery's own first pass still
  skips a SKILL.md it cannot read, as it did before this change and as every other caller of
  discovery relies on; changing that is outside this PR.
- **`agent:` naming anything other than claude is not registered here.** So MulmoClaude never takes
  a window it would then run with the wrong agent.
- A scheduled tick now claims its window in the workspace first. Manual runs ("Run now") do not
  claim.
- Task ids are unchanged (`skill.<name>`), so saved state and history carry over.

## The host owns scanning

Discovery, precedence between scopes (MulmoClaude: workspace over user, plugins excluded), and
reading each SKILL.md stay in the host. Core takes the sources already in precedence order.

## Not here

- `tasks.json` user tasks: receptron/mulmoterminal#4022.
- Catch-up: missed windows stay unrun.
- Both hosts writing the same scheduler state file: mulmoclaude#3829 and #3830.
