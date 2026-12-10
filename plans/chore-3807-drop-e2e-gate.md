# chore: drop the `changes` gate in front of e2e (#3807)

## Problem

In `pull_request.yaml`, `e2e` had `needs: changes`. `changes` takes seconds to run but queues for
a runner first, so e2e waited twice — once behind `changes`, once for itself — while every other
job queued as soon as the run was created. e2e is usually the job that finishes a PR's CI last,
so its late start delays the whole PR.

## Decision

Remove the gate: delete the `changes` job and e2e's `needs` / `if`.

The gate skipped e2e for PRs touching only `packages/mulmoclaude/src/lang/**` (ad6029460). It
never fired: no PR merged since 2026-06 was translation-only. Moving the check into e2e's first
step (the issue's other option) would keep a skip nobody uses at the price of an `if:` on every
later step, which a new step easily forgets. A translation-only PR now runs e2e too.

## Verification

- `actionlint`, `zizmor`; this PR's own CI (e2e starts without waiting on `changes`).
- After merge, compare PR push → last-job time before and after, as the issue asks.
- Re-check the "never fired" claim:
  `git log origin/main --merges --first-parent --format=%H | while read h; do git diff --name-only $h^1...$h^2 | grep -qv '^packages/mulmoclaude/src/lang/' || echo $h; done`
