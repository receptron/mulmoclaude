# Changelog

Newest first. Each entry corresponds to a tagged release. Written in English.

## @mulmoclaude/core@7.16.0 — unreleased

**A host can keep its workspace writes inside the workspace.** `configureWorkspaceBoundary({ root, enforced })`, new in `./files`, makes `writeFileAtomic` and `writeFileAtomicSync` refuse a path named inside the workspace whose folder leads outside it. Core's own appends, copies, moves and deletes in the workspace follow the same rule, the voice-input model folder and the calendar state lock included. While it is enforced the staging file always gets a unique name, whatever `uniqueTmp` says, and a path inside the workspace spelled with a `..` after a name, or ending in a separator, `.` or `..`, is refused rather than folded on paper, since a link on the way can make it land elsewhere. With no boundary configured, or while `enforced()` is false, the file helpers behave as before. Some callers change either way: a model download writes to a `.partial` file of its own and a collection export replaces the previous one only when it is complete, and keeps it when the swap fails; imports do the same. A replacement fills a folder of its own under a name no one else has and removes nothing it did not make: what an earlier run left beside the folder (a `.mulmoclaude-replacing-<name>` folder, or one of these after a crash) is left for the user, and a `.mulmoclaude-previous-<name>` folder found while the folder itself is there makes it refuse rather than remove either, until someone removes it. A file at that name is never moved or removed: a replacement refuses, and restoring and deleting leave it. Only a copy this run set aside is removed after the swap, and when that fails it stays under the set-aside name. A delete archives an installation only when it holds the skill, and otherwise archives the active copy. Exports run one at a time per workspace, and so do imports, so two same-named collections imported together no longer take one place. An export whose records folder, or an optional folder of the bundle, cannot be read fails instead of leaving it out. A fresh import keeps a collection or a record that appeared while it ran, and an import or export cut short by a crash is put back on the next one when it can be (one that cannot is logged and left aside, and one holding a collection's records is not moved: the import refuses). A calendar push stops when the folder or database of the collection's records cannot be reached, and leaves the event of a record that is stored but cannot be read, instead of reading either as deleted. Folders copied for an archive or an export are left writable by their owner, and a delete refuses (`changed`) when an import or another delete ran after the count passed as `changesSeen` was read, which a caller reads before loading the collection (without it, the count is read when the delete starts). An import refuses (409) a skill whose active folder holds a link or is a link to anything but its own installation (or to an installation that is itself a link), and one whose installation, its set-aside copies or the active copy it prunes hold the active skills, the installed skills, the records the bundle brings, or any place a collection of the workspace keeps (records, database, data-source file, or another collection's skill) as discovery reads its active or installed schema, an installation with no active copy included, asked again after an interrupted install is put back. The check is narrower than every way a schema can point at another collection's places: a collection a same-named user or feed collection hides, one set aside by an interrupted install, an unreadable schema, a schema changed while a delete waits and the lower-level `writeCollectionExport` (which checks only the `keep` it is given) are not covered, as none were before. A fresh import reports a skill it installed but could not activate (500) until an import activates it; an update whose active copy could not be refreshed still succeeds while an active copy can be found. An import no longer removes the `.importing-<slug>` and `.backup-<slug>` folders an earlier version's import could leave beside the install: either may hold the only copy of an install or another collection's records, and discovery skips both, so they are left for the user to remove. A delete refuses (`overlaps`) when the archive, the active skills, the installed skills, its own data-source file or any place another collection keeps lies inside a folder or is a file it removes (a database shared with another collection, for one), when its own records lie in a copy left aside by an interrupted import, or when a skill copy, a set-aside copy, the records or a database file it archives is, or holds, a link into what it removes or to nothing. An export refuses (409) when its folder, or a set-aside copy of it, holds any place a collection of the workspace keeps, and when the skill folder holds a link. Every folder these checks ask about is refused too when it holds any link, wherever it leads, and every entry of the active skills folder is a skill they keep, whether or not it is a collection; a name is the collection's own skill when it is the slug, or differs from it only in case and is the same folder entry (`lstat` device and inode). While the rule is enforced, a delete or a feed removal refuses, before removing anything, when a path it would remove after another is reached through a folder link, wherever the link leads, so some safe layouts are refused too. The calendar state lock asks again where it leads each time it tries, and a refusal stops it instead of letting it proceed unlocked. A voice-input model download fails when the models folder leads elsewhere by the time it completes, and a model file that is gone no longer reports ready. `loadProjectCollection(slug, workspaceRoot)` loads a collection from the project scope only; `loadStagedCollection(slug, workspaceRoot)` loads its installed copy, and `storedItemIds(dataDir)` lists the ids of the records stored in a records folder. While the rule is enforced, a copy into or out of the workspace is made a piece at a time through open files, so a file of any size is copied; with neither end covered it is the plain `copyFile`. These, and the order of a feed refresh, change on a host without a boundary too.

**New exports** from `./files`: `configureWorkspaceBoundary`, `workspaceEntryPath`, `workspaceFolderPath`, `isWorkspaceEscapeError`, `leadsOutsideWorkspace`, `appendFileAtPath`, `assertAppendableAtPath`, `createFileAtPath`, `writeFileAtPath`, `copyFileAtPath`, `copyFileAtPathSync`, `readTextAtPath`, `readTextAtPathSync` and `appendFileVerifiedInScope`. `writeFileVerifiedInScope` takes an optional `mode`. From `./utils`: `withKeyedLock`. From `./collection/server`: `withCollectionChange`, which an import, an export and a delete all take, one at a time per workspace and process, however the workspace root is spelled; and `collectionChangeCount`, how many times an import or a delete has started or finished in a workspace. An export reads the collection only once it holds the lock. `deleteCollection` takes an optional `changesSeen` (that count, read before the collection was loaded) and returns `{ kind: "changed" }`, removing nothing, when an import or another delete has run since, or the collection's places differ. An export fails, keeping the previous one, when a required bundle file is gone by the time it is copied.

Every workspace consumer's core range moves to `^7.16.0` with this release.

## @mulmoclaude/core@7.14.0 — 2026-12-19

**A `path` to an existing file is checked by the file it resolves to** (#3888). `createByPathFileOps` and `existsAsFile` applied the extension check to the name they were given; the resolved file must now have one of the extensions too. Both take an optional `refusesTarget`, so a host can decline a resolved file. Reads and writes go through the verified-open helpers, `stat` on a folder named like a document fails as `read` already did, and a missing file's error carries `code: "ENOENT"`.

**New export `openResolvedFile`** from `./files`: opens an already resolved file and returns the verified handle.

Every workspace consumer's core range moves to `^7.14.0` with this release.

## @mulmoclaude/core@7.13.3 — unreleased

**A reload no longer overtakes a run that is still being saved** (#3830). A host that calls `initScheduler` again to reload (MulmoTerminal does when the built-in task set changes) loaded `config/scheduler/state.json` outside the queue that state updates go through. A load that read the file before an in-flight save landed planned catch-up without that run and ran its window again, and showed the run as missing until the next save. The load now waits in the same queue, so it reads what every earlier update saved. The other half of the issue, two hosts rolling each other's counters back by saving whole snapshots, was closed for core's writers by #3835: each update re-reads the file and merges its one entry, with the file winning for every task it holds. A host that writes the file itself outside core (MulmoTerminal's first-run seed) is not covered.

Every workspace consumer's core range moves to `^7.13.3` with this release.

## @mulmoclaude/core@7.13.2 — 2026-12-14

**A system task that has never run is caught up after a window it missed** (#3842). A task with no `lastRunAt` read to the catch-up plan as just registered and was owed nothing, and since nothing was written, every boot read it that way: a window the host was never up for never ran once. `initScheduler` now gives each such task the boot time as `lastRunAt` (one clock reading for all of them, and the next window as `nextScheduledAt`; counts stay), skipping a schedule that can never fire, through the same locked re-read-and-merge as every other update, so the boot after a missed window catches it up and a run another host recorded meanwhile is kept. A failed seed is logged and retried on the next boot. The first scheduled tick after start-up no longer runs a window start-up covered — one that began before the process started, or one the start-up catch-up ran or skipped (even if saving that failed). Only what the process knows counts: a run another host saved is not read before a tick. A start-up skip that moves the cursor now also moves the next run time past it. Known limit: two hosts booting either side of a boundary, the later one seeding first, can cost that window once (its run, or its result). MulmoTerminal seeded the same instant itself, outside the lock, and can drop its copy.

Every workspace consumer's core range moves to `^7.13.2` with this release.

## @mulmoclaude/core@7.13.1 — 2026-12-14

**A logs path that cannot be created no longer stops the scheduler** (#3829). `initScheduler` created `data/scheduler/logs` before loading `config/scheduler/state.json`, so a regular file at that path rejected start-up: the state was never loaded, system tasks did not start, and the task list served no runs. The directory is now created only when a log entry is appended, as it already was, so a broken logs path costs the run logs (each one warns "log persistence failed") and nothing else. The erasure the issue reported, a save made before the state was loaded replacing every task's history, was already closed by #3835 and #3839: every save reads the file again first and merges one entry (the cross-process lock around it stays best effort). Regression tests now pin both cases.

Every workspace consumer's core range moves to `^7.13.1` with this release.

## @mulmoclaude/core@7.13.0 — 2026-12-14

**An unreadable scheduler state file is refused instead of overwritten** (#3833). `initScheduler` rejects when `config/scheduler/state.json` cannot be read, is not a regular file (a link, even a dangling one, a directory, a FIFO), is not valid UTF-8, or holds anything but well-formed task entries (a `lastRunAt` must be a date); the error names the file, and the parser's excerpt of its text stays in `cause`. Every later state update reads the path again before it saves, so while it stays that way each update is refused and logged, and nothing is saved over history that was not read. Only a missing file starts empty. `assets/helps/error-recovery.md` has the recovery steps.

`@receptron/task-scheduler` moves from a peer dependency to a dependency, at `^2.0.0`, so a host still on task-scheduler 1.x can take this release without a peer conflict and still gets the stricter load.

Every workspace consumer's core range moves to `^7.13.0` with this release.

## @mulmoclaude/core@7.12.1 — 2026-12-14

**Scheduler run state is merged, not overwritten** (#3835). Every update to `config/scheduler/state.json` now takes a cross-process lock, reads the file again, and changes only its own task's entry, so two hosts on one workspace keep each other's run history and their run counts add up. A late run increments only `totalRuns`, and an older catch-up skip changes nothing; an update whose save failed is logged and dropped rather than replayed; updates from one process are queued; the lock is not used through a linked directory or a lock file that is not a regular file. The lock is `withFileLock` in `utils/fileLock.ts`, lifted from the calendar state lock, which now wraps it with unchanged behaviour and messages.

Every workspace consumer's core range moves to `^7.12.1` with this release.

## @mulmoclaude/core@7.10.0 — 2026-12-11

**Recurrence on a weekday of the month** (#3819, PR #3823). `spawn.every` takes `weekOfMonth` — `[1, 3]` for the first and third, `[-1]` for the last — with an optional `weekday` (`sun` … `sat`); without one, the record's own date decides the weekday. Month and year units only, instead of `dayOfMonth`. The next date is the next match later in the same month, else the first match `interval` months on; a month without the week (no fifth Friday) is skipped. New exports from `collection/server`: `nextWeekdayOfMonth`, `nthWeekdayOfMonth`, `weekdayOf`. `advanceTriggerDate` now returns `CivilDate | null` (null only when a weekday rule matches no date). `assets/helps/collection-skills.md` documents the keys.

Every workspace consumer's core range moves to `^7.10.0` with this release.

## @mulmoclaude/core@7.9.1 — 2026-12-03

**A bundled skill that builds a plugin with the user** (#3729, PRs #3760 and #3763). `assets/skills-preset/mc-mulmoclaude-plugin-create/` asks what the tool is for, scaffolds it with `create-mulmoclaude-plugin` under the workspace's `plugins/src/`, builds, packs and installs it, and tries it — again after every change. MulmoClaude's Settings → Installed plugins → Make a plugin starts it. It landed just after 7.9.0 was published, so 7.9.0 does not contain it; this entry had been listed under 7.9.0 by mistake. Its page step says that an open page now loads a new or changed card by itself (#3773).

Every workspace consumer's core range moves to `^7.9.1` with this release.

📦 **npm**: [`@mulmoclaude/core@7.9.1`](https://www.npmjs.com/package/@mulmoclaude/core/v/7.9.1)

## @mulmoclaude/core@7.9.0 — 2026-12-03

**`plugin add` takes a GitHub URL** (#3769, PR #3770). `parseInstallSource` now reads the URL a browser shows for a repository or one of its releases: `https://github.com/<owner>/<repo>` (the latest release) and `…/releases/tag/<tag>` mean the same as `github:<owner>/<repo>` and `github:<owner>/<repo>#<tag>`. Only `https` on `github.com` / `www.github.com` is accepted, with no credentials and no port other than the https default; owner, repo and tag are checked on their own, so a percent-encoded `/` or `#` cannot move a boundary. Any other URL is refused with the shapes that are accepted, instead of "not an npm package name". The ledger still records the `github:` form.

Every workspace consumer's core range moves to `^7.9.0` with this release.

📦 **npm**: [`@mulmoclaude/core@7.9.0`](https://www.npmjs.com/package/@mulmoclaude/core/v/7.9.0)

## @mulmoclaude/core@7.8.1 — 2026-12-03

**The error-recovery help describes the sandbox image's background refresh** (#3728, PR #3745). "Sandbox CLI frozen at an old version" in `assets/helps/error-recovery.md` now says that MulmoClaude rebuilds a stale sandbox image in the background, and when it does not. This landed just after 7.8.0 was published. No code changes.

Every workspace consumer's core range moves to `^7.8.1` with this release.

📦 **npm**: [`@mulmoclaude/core@7.8.1`](https://www.npmjs.com/package/@mulmoclaude/core/v/7.8.1)

## @mulmoclaude/core@7.8.0 — 2026-12-03

**Plugin-ledger edits survive a concurrent writer** (#3703, PR #3741). `installRuntimePlugin` used to write back the ledger it read before downloading, so a plugin another writer installed or removed meanwhile was undone. Every ledger edit now holds a cross-process lock file (`plugins.json.lock`), and the install's write reads the ledger again under it; an install whose replaced entry changed since the plan fails without writing. Nothing removes another writer's lock; a writer that waits past `LEDGER_LOCK_WAIT_MS` fails, and names the lock file when its recorded pid is not running.

- New exports from `./runtime-plugins`: `withLedgerLock`, `LedgerBusyError`, `ledgerLockPath`, `processIsRunning`, `LEDGER_LOCK_WAIT_MS`, `LedgerLockDeps`.
- `assets/helps/error-recovery.md`: a section for the busy, dead-writer and changed-in-the-ledger install errors.
- `assets/helps/spreadsheet.md`: the Available Functions list matches what `@gui-chat-plugin/spreadsheet` 5.2.0 registers (PR #3726).

Every workspace consumer's core range moves to `^7.8.0` with this release.

📦 **npm**: [`@mulmoclaude/core@7.8.0`](https://www.npmjs.com/package/@mulmoclaude/core/v/7.8.0)

## @mulmoclaude/core@7.7.2 — 2026-12-02

**The sandbox and error-recovery helps name the app's new source paths** (#3695, PR #3724). The sandbox mount table now says where the app's `server/` and `src/` live — `packages/mulmoclaude/` in a source checkout, `dist/` inside the installed `mulmoclaude` package — and two source pointers in `assets/helps/error-recovery.md` now name `packages/mulmoclaude/server/...`. No code changes.

Every workspace consumer's core range moves to `^7.7.2` with this release.

📦 **npm**: [`@mulmoclaude/core@7.7.2`](https://www.npmjs.com/package/@mulmoclaude/core/v/7.7.2)

## @mulmoclaude/core@7.7.1 — 2026-12-02

**The bug-report FAQ points at the app's new source paths** (#3695, PR #3714). The app moved into `packages/mulmoclaude`, so the `source:` lines in `assets/helps/bug-report-faq.md` that named `server/...` now name `packages/mulmoclaude/server/...`. No code changes.

Every workspace consumer's core range moves to `^7.7.1` with this release.

📦 **npm**: [`@mulmoclaude/core@7.7.1`](https://www.npmjs.com/package/@mulmoclaude/core/v/7.7.1)

## @mulmoclaude/core@7.7.0 — 2026-12-01

**The unpacked plugin cache is keyed by the package file's bytes** (#3709, PR #3710). This is for hosts that read the ledger again while running: receptron/mulmoterminal#3714 offers a newly installed plugin without a restart.

- **New location.** `prepareLedgerEntry` unpacks an entry to `plugins/.cache/<name>/<version>/<sha256 of the package file>/`, not `<name>/<version>/`.
  - Different bytes of one version unpack to a different folder, so the server entry is imported from a new `file://` URL. A same-version reinstall, two ledger paths sharing a basename, and a file replaced in place by hand are all covered.
  - Node caches ESM by URL, so a host reloading the ledger is no longer handed the module it imported before.
  - Browser View URLs are built by hosts from name and version, so they are unchanged by this.
- **One read.** The package file is read once, from one non-blocking handle and bounded to 50 MiB. Those same bytes are hashed and piped to `tar`, so what is unpacked is what the key names, and a FIFO is refused at open.
- **Atomic publish.** Unpacking goes into a unique sibling folder, which is renamed into place (`extractBytesAtomically`, `publishStaged`).
  - Two hosts unpacking the same entry at once no longer see each other's partial tree.
  - A complete folder already there is kept, and nothing at the destination is ever removed.
- **Install no longer deletes the version folder** on a same-version replacement (`dropStaleCache` removed). A host may still be serving from it.
  - Old folders, in both the old and the new layout, stay on disk, as an uninstalled plugin's already did.
  - An existing old-layout cache is not read; the next start unpacks each entry once into its new folder.
- **Hosts are unaffected.** They use `plugin.cachePath` as returned.

Every workspace consumer's core range moves to `^7.7.0` with this release.

📦 **npm**: [`@mulmoclaude/core@7.7.0`](https://www.npmjs.com/package/@mulmoclaude/core/v/7.7.0)

## @mulmoclaude/core@7.6.0 — 2026-12-01

**Installing a runtime plugin from a package file on disk** (#3705, PR #3706). `installRuntimePlugin` accepts a third source, `file:<absolute path>.tgz`, beside npm names and `github:` releases. It is for a plugin author's own loop (build, `npm pack`, install, try) without hand-editing `plugins.json`; receptron/mulmoterminal#3714 is the first intended caller, an agent building a plugin inside MulmoTerminal.

- `parseInstallSource` reads `file:` followed by an absolute path ending in `.tgz`, normalized. A relative path is refused (core has no working directory; the host resolves it), as are a path not ending in `.tgz`, an empty path and a NUL byte. A bare path without the prefix is still parsed as an npm name and refused. A folder is not a source: packing it would run its lifecycle scripts.
- `fetchPackage` reads the file and never the network. The file is opened once (non-blocking) and its kind and size come from that handle, so a path swapped after the check is not read; a non-regular file (a directory, a FIFO) is refused at once. The read is bounded (`readAtMost`, one chunk past the package byte limit at most) and has the download deadline (`withDeadline`); at the deadline no further read starts, and a read already stuck in the kernel keeps its handle until it returns, since Node cannot cancel it.
- The package's own `package.json` decides its name and version, with the same inspection as npm and GitHub (no plugin code runs). The bytes are copied into `plugins/` under the content-hashed name, and the ledger's `source` is `file:<path>`; the entry does not depend on the original file.
- The `@mulmoclaude/core/runtime-plugins` exports are unchanged; `file:` goes through the same `installRuntimePlugin` and `parseInstallSource`.

npm and `github:` installs are unchanged. Workspace consumers keep `^7.5.0`: none of them uses the new source yet.

📦 **npm**: [`@mulmoclaude/core@7.6.0`](https://www.npmjs.com/package/@mulmoclaude/core/v/7.6.0)

## @mulmoclaude/core@7.5.0 — 2026-11-30

**Installing a runtime plugin from npm or a GitHub release** (#3690, PR #3692). 7.4.0 moved the ledger and the loader into `@mulmoclaude/core/runtime-plugins`; this release adds the half that WRITES the ledger, so every host that opens the same workspace installs a plugin the same way. MulmoTerminal's CLI and Settings (receptron/mulmoterminal#3642) are the first callers; this release adds no command or screen to either app.

New in the subpath (server-only, every piece of I/O injected — `fetch`, paths — so it runs without the network in tests):

- `parseInstallSource(input)` — `<npm name>[@<exact version or dist-tag>]` or `github:<owner>/<repo>[#<tag>]`. An npm name must be valid for a new package under validate-npm-package-name 7.0.1, including its reserved names and Node's builtin module names; a leading `.` is refused in every segment, stricter than npm, for path safety. A version range is refused.
- `fetchPackage(source, deps)` — npm: the packument, then the version (exact, dist-tag or `latest`), then the tarball, checked against `dist.integrity` by the strongest of sha512 / sha384 / sha256 (sha1 and a missing integrity are refused). GitHub: the release, then exactly one `*.tgz` asset (none or several is refused), checked against the asset's `sha256:` digest when GitHub records one. Registry and API bases must be https, and an optional GitHub token is sent only to the configured API origin. Every download has a deadline covering headers and body, and a size cap enforced while reading.
- `inspectPackage(bytes, pluginsDir)` — the expanded size is bounded before anything is unpacked; the package is unpacked into a temporary folder beside `plugins/`, and refused when it holds a link leading outside itself or its server entry is missing, outside it, or not a regular file. Name and exact version are read from its `package.json`. No plugin code runs.
- `withLedgerEntry` / `withoutLedgerEntry` / `readLedgerForWrite` / `writeLedger` — edits over the RAW parsed ledger, so a hand-written entry the parser skips is kept; one entry per name; a non-array ledger is refused rather than overwritten; the write is atomic.
- `installRuntimePlugin(input, deps)` / `uninstallRuntimePlugin(name, paths)` — the whole flow: parse, fetch, inspect, the host's `confirm(plan)`, then the package file under npm's name plus a short hash of its bytes (never over an existing file with different bytes), the stale unpacked copy of that version removed, and the ledger written; a failed ledger write removes the new file. Uninstall removes the ledger entry and leaves the files.

`LedgerEntry` gains an optional `source` (`npm:<name>@<version>` or `github:<owner>/<repo>#<tag>`). `isLedgerEntry` still requires only the four original fields, so ledgers written by older hosts read as before.

The loader also gains a check: an entry whose realpath leaves its unpacked folder is skipped at load, and the extraction marker can no longer be written through a link the archive supplied.

Not in this release: two installs racing on one ledger (the write is atomic; the later writer wins), and the concurrent cold-extraction race raised on #3691.

Every workspace consumer's core range moves to `^7.5.0` with this release.

📦 **npm**: [`@mulmoclaude/core@7.5.0`](https://www.npmjs.com/package/@mulmoclaude/core/v/7.5.0)

## @mulmoclaude/core@7.4.0 — 2026-11-30

**New subpath: `@mulmoclaude/core/runtime-plugins`** (#3690, PR #3691). The runtime-plugin ledger and loader that MulmoClaude kept in its host now live in core, so every host that opens the same workspace — MulmoTerminal is the second (receptron/mulmoterminal#3642) — reads `plugins/plugins.json`, extracts each plugin's tgz and loads it with the same code. A plugin installed through one app then loads the same way in the other.

The subpath is server-only and exports:

- `parseLedger(raw)`, `isLedgerEntry`, `LedgerEntry` — the entries of a parsed ledger that count; a non-array reads as empty.
- `toPackageJson`, `resolveEntrySpecifier` — the fields the loader reads from a plugin's `package.json`, and its entry point across the four legal `exports` forms plus `module` / `main`.
- `extractTgz`, `isCacheValid`, `EXTRACT_MARKER` — extraction into the version-keyed cache slot, with a completion marker so a partial extract is redone.
- `prepareLedgerEntry(entry, roots, log)` — both of an entry's paths anchored inside their roots before any disk probe, the tgz present, and extracted unless a complete extract is already there.
- `loadPluginFromCacheDir(name, version, cachePath, { runtimeFor, log })`, `resolveExecute`, `ensureInsideBase`, `RuntimePlugin` — loading the `TOOL_DEFINITION` and handler of a factory or legacy plugin.

The host injects what is its own: the logger, and the runtime a factory plugin is built with. The code moved verbatim from MulmoClaude's `server/plugins/runtime-loader.ts` and `server/utils/files/plugins-io.ts`, and MulmoClaude now uses it; behaviour there is unchanged, which was checked by running the old code beside the new over generated ledgers, `package.json` files and plugin modules.

Every workspace consumer's core range moves to `^7.4.0` with this release.

📦 **npm**: [`@mulmoclaude/core@7.4.0`](https://www.npmjs.com/package/@mulmoclaude/core/v/7.4.0)

## @mulmoclaude/core@4.5.0 — 2026-08-30

Three new modules ship here, and the collection plugin and the host both depend on them — this release has to land before either.

**Icons are classified before they are drawn** (#2986, PR #2988; #3003, PR #3006). A `schema.icon` that is not a Material Symbols name — an emoji, most often — used to be handed to the icon font anyway, which rendered it at the font's own metrics and let it overlap the button beside it. `src/collection/core/iconGlyph.ts` decides what a given string _is_ before anything renders it, and `src/plugin-vue/IconGlyph.ts` is the component every surface now goes through. Emoji are supported deliberately rather than by accident, the icon-font path carries a11y attributes, a blank fallback no longer produces an empty glyph, and the containment that keeps an oversized glyph inside its box no longer depends on the build configuration.

**Collections and feeds carry an accent colour** (#2987, PR #2998). `src/collection/core/accentColor.ts` holds the parsing and the palette; `schema.ts` / `schemaZ.ts` / `uiTypes.ts` carry the field. Two review findings shaped the final form: the colour was not persisted, and an invalid colour took the whole collection down with it rather than falling back.

**`src/collection/core/shortcutInfo.ts`** is the one place an index row becomes the `{slug, title, icon, color}` that a pinned shortcut reconciles against. The collections index and the feeds index each did this inline, and the subtle half was identical in both: `color` has to be _added_ only when there is one and never assigned as `undefined`, because the remote-host handlers pass these shapes through `Jsonify`, which drops `undefined` from a member union. Two copies of that is how they drift.

**Atomic writes retry longer when they can afford to** (#2972 follow-up). `files/atomic.ts` now keeps two rename-retry ladders instead of one. The async ladder grew from ~430 ms to ~4 s because waiting is nearly free there — the call yields — and the old budget was not enough on a loaded Windows CI runner, where the notifier's `active.json` write lost the rename and threw while the contention it was retrying through had long since cleared. The sync ladder stays at ~430 ms on purpose: `sleepSync` parks the whole thread, so a long budget there does not delay one write, it freezes the process. Both budgets are exported so a test can assert what they cost rather than hard-coding a second copy of the numbers.

Help content also moved, and it ships as code through `files: ["dist", "assets"]`: `error-recovery.md` gained a substantial new section, `mulmoscript.md` grew by roughly the same amount, and `bug-report-faq.md`, `business.md`, `gemini.md`, `presentation-deck.md` and `storyteller.md` were all touched. `collection/server/manageTool.ts`, `paths.ts` and `discovery.ts` carry the server-side wiring for the above.

📦 **npm**: [`@mulmoclaude/core@4.5.0`](https://www.npmjs.com/package/@mulmoclaude/core/v/4.5.0)

## @mulmoclaude/core@4.4.2 — 2026-08-26

Documents the search-box relay for custom collection views (#2959, PR #2963) in the help file the agent reads when it authors one.

- `assets/helps/custom-view.md` gains a **One search box** section for the two new `window.__MC_VIEW` fields — `searchQuery` (the live text in the app's own search box) and `onSearchQueryChange(cb)` (fired when the user types there). The point it makes to a view author is _do not build a second search box_: the app's box stays on screen while a custom view renders, so the user already expects it to drive the view. It also records the two behaviours an author has to know — `searchQuery` updates synchronously, so re-reading it inside a render is never a keystroke behind, while the callback is debounced at roughly 150 ms.
- The runtime-contract header was corrected in the same pass. It said the bootstrap runs "before any of your scripts run", which was true in practice but did not say where the boundary is: the host injects at the very start of `<head>`, so anything in `<head>` or `<body>` sees `window.__MC_VIEW`, and only a `<script>` placed _before_ `<head>` would not.

Help content is code as far as releases go — it reaches the agent through `files: ["dist", "assets"]`, so a docs-only change still has to be published. The runtime half of this feature is `@mulmoclaude/collection-plugin@4.4.0` and the host half is `mulmoclaude@1.14.0`; all three shipped together because the feature is incomplete without any one of them.

Every workspace-internal declared range for `@mulmoclaude/core` was swept to `^4.4.2` in the same commit.

📦 **npm**: [`@mulmoclaude/core@4.4.2`](https://www.npmjs.com/package/@mulmoclaude/core/v/4.4.2)

## @mulmoclaude/core@4.4.1 — 2026-08-25

Fixes the scheduler's `interval` due-check, which counted from the current UTC midnight instead of the epoch (#2937, PR #2955). Because `msSinceMidnight` resets to 0 every day and never exceeds 24h, `rounded % intervalMs === 0` could only be true at 00:00 once the interval was a day or longer: every `interval` of 24h or more collapsed into "daily at 00:00" regardless of its value. A skill scheduled `interval 168h` ran 21 times in 21 days — seven times the intended rate, at seven times the API cost. Intervals that do not divide 24h evenly (`7h`, `50m`) drifted the same way, their final window of each day cut short by the midnight phase reset.

`@receptron/task-scheduler` (this monorepo's `packages/scheduler`) already exported `isDueAt()`, the epoch-anchored counterpart of the `nextWindowAfter()` the adapter used for `nextScheduledAt` and catch-up — the host simply never called it, and its private copy drifted. The conversion, the guards and the due-check now live in one place (`packages/core/src/scheduler/schedule-window.ts`), so firing, catch-up and the "next run" the UI shows share a single window definition.

**Behaviour change**: `interval` windows are anchored to the epoch. `interval 168h` fires every Thursday at 00:00 UTC (1970-01-01 was a Thursday) instead of every day; the value the UI already displayed as `nextScheduledAt` is now the value it actually fires on. Intervals dividing 24h (`1h`, `6h`, `30m` — every built-in system task) keep their existing times, and `daily HH:MM` is unchanged. That last claim was proved rather than argued: a differential harness ran the pre-fix `isDue()` beside the new implementation over 1,177,600 generated inputs (valid and malformed times, on- and off-tick offsets, 1s and 60s ticks) with zero divergence on the daily branch, and zero divergence from the library's `isDueAt()` on the interval branch.

### Also in this release

- Catch-up no longer aborts startup on an unusable schedule. `initScheduler()` computes the catch-up plan before the tick engine's guard applies, so a persisted `intervalMs: 0` filled `listMissedWindows()` with `NaN`, hit its cap, and threw `RangeError: Invalid time value` — killing scheduler initialization for every task in the process. Such schedules are now excluded from catch-up (with an error naming the offending field) while remaining registered, which is where the task-manager reports them. Found by Codex review on PR #2955.
- `lastRunAt` now records the window a run belongs to rather than the wall clock. `computeCurrentWindow()` searched forward from "now minus one period", which returns the _preceding_ window when the tick lands exactly on a boundary and _tomorrow's_ window for a daily task read a second late — after which the caller discarded it for the execution timestamp. It now takes the tick's own clock (`TaskRunContext.now`) and the latest window at or before it. Found by CodeRabbit review on PR #2955.
- Daily times outside `[0, 24h)` are rejected instead of wrapping. `"24:00"` resolves to the next day's midnight and `"-1:00"` to the hour before it, so delegating to the library unguarded would have turned a typo that never fired into one firing daily — or 61 times a day.
- Window serialization is guarded against values outside the `Date` range. An `intervalMs` large enough yields a finite next window that `toISOString()` rejects with `RangeError`, which the state writer swallowed along with the entire run record. Found by CodeRabbit review on PR #2955.
- A schedule that can never fire no longer reports a `nextScheduledAt`, and the "this task will never run" diagnostic (#2765) now covers unusable intervals as well as malformed daily times.
- Docs: `docs/task-manager.md` schedule semantics rewritten for epoch anchoring and repointed at the shared helper; `docs/scheduler-guide.md` and `.en.md` gained the anchoring note and dropped an incorrect claim that `daily HH:MM` can select a weekday; `docs/shared-utils.md` catalogues `schedule-window.ts`.

Every workspace-internal declared range for `@mulmoclaude/core` was swept to `^4.4.1` in the same commit.

📦 **npm**: [`@mulmoclaude/core@4.4.1`](https://www.npmjs.com/package/@mulmoclaude/core/v/4.4.1)

## @mulmoclaude/core@3.0.0 — 2026-08-08

Makes the server-side collection engine safely multi-root, so a downstream host (MulmoTerminal) can serve a collection out of any project directory. MulmoClaude's behaviour is unchanged — it is a single-workspace host, it keeps passing no root, and every item is additive with a default that preserves today's path.

**BREAKING** — `isContainedInWorkspace(absPath)` is gone from `@mulmoclaude/core/collection/server`, and `CollectionHost.workspaceRoot` widened to `string | null`. Hence the major bump: a caret range on a 2.x line would otherwise have handed consumers the removal automatically. Every workspace-internal declared range was swept to `^3.0.0` in the same commit.

### From `plans/feat-collection-multi-root.md`

- `CollectionChangePayload` gained an optional `root`, stamped at every publish site (`io.ts`, `sqliteStore.ts`, `collection-watchers/watcher.ts`) with the root the call was given. Absent means "the host's configured root", so a single-workspace host's payload shape is byte-identical to before. Without it, a write to project A's `tasks` refreshes project B's open `tasks` view.
- `CollectionHost.workspaceRoot` accepts `null` — EXPLICIT-ROOT mode. A host that always passes `opts.workspaceRoot` binds `null`, after which `getWorkspaceRoot()` throws instead of silently resolving against another project.
- `collectionsRegistriesConfigPath()` now takes the root explicitly; the registries-config read chain (`loadRegistriesConfig`, `listRegistries`, `findRegistry`, `fetchAllRegistries`, `rawBaseForEntry`, `fetchManifest`, `fetchBundle`, `previewCollection`, `listRegistry`) accepts an optional `RegistryScope` so Discover works under an explicit-root binding. All parameters are optional and default to the host root.
- Removed `isContainedInWorkspace(absPath)` from `@mulmoclaude/core/collection/server`. It had zero callers and checked containment against the AMBIENT root — exactly the silent-wrong-project failure the rest of this change exists to prevent. Use the pure `isContainedInRoot(absPath, rootPath)`.
- The multi-root contract is now stated in the `collection/server/index.ts` module header and pinned by `test/collection/test_multiRoot.ts`.
- `startCollectionWatchers()` throws when called a second time for a DIFFERENT root instead of returning silently, and the generation claim is taken BEFORE the first await, so two concurrent starts cannot both boot and clobber each other's state (the loser's interval would otherwise escape teardown). Roots are compared NORMALIZED — omitting `workspaceRoot` and naming the host's own configured root are the same generation. `stopCollectionWatchers()` is now a production API: `stop()` → `start(otherRoot)` is how a multi-root host switches projects, it awaits a boot still in flight, and it releases the root claim.
- New `WATCHER_ROOT_CONFLICT` (`@mulmoclaude/core/collection-watchers`) and `COLLECTION_ROOT_REQUIRED` (`@mulmoclaude/core/collection/server`) `err.code` values, plus `peekWorkspaceRoot()` — a non-throwing root read for comparisons. "another root's watcher is running" and "this call forgot its `workspaceRoot`" need different fixes, and a host that catches watcher startup in one fire-and-forget `.catch` should not have to match message text to tell them apart. `collection-watchers` holds one watcher generation per process, so the quiet version left the second root's direct file writes emitting neither live-refresh events nor completion bells. Making watchers genuinely concurrent is separate work: `reconciler.ts` derives each bell's identity from `completionLegacyId(slug, itemId)` and the host adapter takes the same pair, so two roots owning one slug collide on a HOST-FACING contract, not just on a watcher slot.

📦 **npm**: [`@mulmoclaude/core@3.0.0`](https://www.npmjs.com/package/@mulmoclaude/core/v/3.0.0)

## @mulmoclaude/core@0.8.2 — 2026-07-04

Restores the `computeCollectionIcon` export that was published to the workspace source in PR #1957 (dynamic collection icons) but never reached the npm tarball. The mulmoclaude launcher's tarball smoke was failing with `SyntaxError: does not provide an export named 'computeCollectionIcon'` on every push against `@mulmoclaude/core@0.8.1`.

### From PR #1957 — feat(collections): dynamic collection icons based on data state

- Collection schemas can declare an optional `dynamicIcon` block; launcher shortcut icons then reflect the current state of a source collection's data (weather forecast, todo completion state, etc.).
- Reuses the existing `CollectionWhen` `{field, in}` predicate for `rules`; absent `dynamicIcon` = static `schema.icon` (unchanged).
- New public exports on `@mulmoclaude/core/collection/server`: `computeCollectionIcon`.
- New public exports on `@mulmoclaude/core/collection`: `dynamicIcon.ts` pure resolver + `where.ts` predicate helper.
- `CollectionSummary.iconSources` tells the client which collection channels to watch for reactive icon refresh.

📦 **npm**: [`@mulmoclaude/core@0.8.2`](https://www.npmjs.com/package/@mulmoclaude/core/v/0.8.2)
