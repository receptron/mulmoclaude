# chore: stop cancelling lint_test (Windows) runs on main (#3805)

## Problem

`lint_test_windows.yaml` had `cancel-in-progress: true` for every event. On main the group is
always `refs/heads/main`, so each push cancelled the run in flight and that commit never got a
Windows result. A breakage could not be narrowed to a commit afterwards.

## Decision

`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`, group unchanged.

- PR: unchanged — the ref is `refs/pull/<n>/merge`, a newer push still cancels the older run.
- push to main / schedule / workflow_dispatch: a running run always finishes. GitHub keeps one
  waiting run per group and a newer push replaces it, so commits pushed during a run are still
  skipped — accepted, so Windows runner use stays at one run (two Node cells) at a time.
  Every-commit coverage (a per-run group) was considered and declined for runner pressure on
  busy push days.

## Verification

- `actionlint`, `zizmor`.
- After merge: the `gh run list ... --event push` count from #3805 should show no `cancelled`
  runs other than timeouts.
