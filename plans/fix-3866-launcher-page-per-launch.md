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
  - `launcherPageName(kind, id)`: `mulmoclaude-<kind>-<id>.html`, `id` 16 random
    hex digits per launch.
  - `publishPage(dir, kind, html)`: creates that new name with `wx` (0600 on
    POSIX; on Windows the directory's ACL decides) and writes it whole
    (`writeFileSync` on the descriptor; a single `writeSync` can stop short).
    No draft and rename: the name is new, and the browser is opened only after
    the write, so no reader sees a partial page. A write that fails after the
    file was created removes it and rethrows the write's error; a name already
    taken fails with EEXIST and is left alone.
  - `stalePageNames` (pure) and `removeStalePages(dir)`: when a page is shown,
    drop pages older than a day whose name is exactly one `publishPage` makes,
    regular files only (`lstat`), each removal on its own so one failure skips
    only that entry, never throwing. The old fixed names are left alone: an
    older launcher may be writing one at that moment.
- `showPage` sweeps, publishes and opens; the opener is injectable for tests.

## Not in scope

Two cold starts that overlap can also both pick the same free port, since
neither server is listening yet; the second server then fails to bind. That
is a separate race in port selection.

## Verification

- `test_pageFile.ts`: naming; the one-day limit pinned to `ONE_DAY_MS`; the
  stale filter both ways (old / fresh / exactly at the limit / not a regular
  file / every wrong width, case and kind / legacy names); two publishes keep two
  intact pages; 0600; missing directory; a failed open, a failed write after
  creation, and a write the kernel cuts short (`ulimit -f`, POSIX) each leave
  nothing and throw; a taken name keeps its contents; one failed removal does
  not stop the next; real
  pages of both kinds aged and swept; fresh pages, legacy pages, unrelated
  files, links and directories kept; a sweep that cannot remove a page does not
  throw; `showPage` sweeps, writes and hands the path to the opener.
- Mutations of each decision (width, non-hex, regular-file filter, limit,
  boundary, mode, per-entry isolation, sweep dropped from `showPage`) turn a test red.
