# fix: two desktop-icon cold starts share one progress page file (#3866)

## Problem

`start.mjs` wrote the progress page and the error page to fixed names
(`mulmoclaude-starting.html`, `mulmoclaude-error.html`) with `rmSync` then
`writeFileSync`, and opened them detached. Two launches before a server is up
write the same path, so the second can replace the first before the first
browser has read it. Since #3858 each progress page carries its own single-use
pairing code, so the first window could end up with the second launch's code.

## Fix

- `launcher/page-file.mjs` (plain JS: the launcher runs before tsx; bundled into
  both desktop launchers):
  - `launcherPageName(kind, id)`: `mulmoclaude-<kind>-<id>.html`, `id` random
    per launch.
  - `publishPage(dir, kind, html)`: writes a sibling draft (`wx`, 0600) and
    renames it into place, so a browser never opens a partial page and the
    page is never readable by others.
  - `stalePageNames(entries, now, maxAge)` (pure) and `removeStalePages(dir)`:
    at each launch, drop launcher pages and abandoned drafts older than a day,
    including the fixed names older launchers left. Nothing else in the
    directory matches.
- `showPage` sweeps, publishes and opens.

## Not in scope

Two cold starts that overlap can also both pick the same free port, since
neither server is listening yet; the second server then fails to bind. That
is a separate race in port selection.

## Verification

- `test_pageFile.ts`: naming, the stale filter both ways (old / fresh / exactly
  at the limit / unrelated names / legacy names / drafts), two publishes keep
  two intact pages, no draft left, 0600, missing directories.
- Each decision broken in turn (fixed name, `>` → `>=`, match-anything, mode)
  turns a test red.
