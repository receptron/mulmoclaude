# chore: scope the publish smoke's macOS / Windows legs on PRs (#3806)

## Problem

`mulmoclaude_smoke.yaml` triggers on `packages/**` and runs ubuntu + macOS + Windows (#3727).
Since the app moved under `packages/mulmoclaude`, nearly every code PR starts it, so a PR uses
two macOS runners although #3730 cut the PR's macOS share to one cell. The macOS / Windows legs
rarely finish last, but they queue on the org-wide shared macOS pool on busy days.

## Decision (option 2 of #3806, plus a daily run)

- **ubuntu**: unchanged — every PR the workflow's `paths` already match.
- **macOS / Windows on a PR**: only when the PR touches the launch path — what differs per OS
  in the tarball boot (#3727): the smoke scripts, the launcher's `bin/`, the server entry `server/index.ts` (darwin-only boot branches), the `.mjs`
  launcher helpers, the package-root walk-up (`packageRoot.ts` and its callers), the claude CLI
  lookup, the client-dir lookup, and this workflow.
- **push to main, daily schedule, workflow_dispatch**: all three OSes.
- **failure route**: a failed non-PR run files (or comments on) one tracking issue, so a
  macOS/Windows-only regression found after merge has a named destination.

The launcher's `package.json` is left out: replaying merged PRs showed it was what pulled most of them
back onto all three OSes, and its changes are version bumps and dep-range sweeps. Like `lint_test_windows.yaml`, the PR path list earns entries one demonstrated failure at a time.

## Shape

- `scripts/mulmoclaude/smokeOs.mjs` (+ `.d.mts`): pure `smokeOses({ eventName, changedFiles })`
  returning the OS list; CLI reads changed paths on stdin, prints the JSON array.
- `test/scripts/mulmoclaude/test_smokeOs.ts`: every launch-path pattern, non-launch paths,
  every non-PR event, empty / malformed input.
- Workflow: a `scope` job (ubuntu, `git diff base...head`) feeds `fromJSON` into the smoke matrix;
  a `report-failure` job (`issues: write` on that job only) runs when smoke fails outside a PR.

## Verification

- unit tests; `actionlint`; this PR's own CI (it touches the workflow, so all three OSes run).
- After merge, compare push→last-job time and macOS queue time on busy days before/after.
