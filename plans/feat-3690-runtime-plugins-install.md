# feat: install a runtime plugin from npm or a GitHub release — the shared half (#3690)

## Goal

The second half of #3690: the code that INSTALLS a runtime plugin into the workspace ledger, in
`@mulmoclaude/core/runtime-plugins`, so every host that reads the same ledger also writes it the same
way. MulmoTerminal's CLI and Settings section (receptron/mulmoterminal#3642, PR2 / PR3) call it; this
PR adds no command or screen to either app.

## Decisions (from #3690's open questions)

- **Subpath**: stays `@mulmoclaude/core/runtime-plugins` (shipped in 7.4.0).
- **`source` is a real ledger field**, optional: `npm:<name>@<version>` or `github:<owner>/<repo>#<tag>`.
  `isLedgerEntry` still requires only the four original fields and accepts `source` only as a string
  or absent, so a ledger written by an older host
  still reads, and an older host still reads a ledger written by this one.
- **No install entry in MulmoClaude** in this PR.

## What it adds

All server-only, all with the host's I/O injected (`fetch`, paths) so it runs without the network
in tests.

1. **`parseInstallSource(input)`** (pure) — `<npm name>[@<version or dist-tag>]` or
   `github:<owner>/<repo>[#<tag>]`. An npm name must be valid for a NEW package under
   validate-npm-package-name 7.0.1 (its reserved names and Node's builtin module names included), and a
   leading `.` is refused in every segment, which is stricter than npm, for path safety. Anything else is
   refused with a reason.
2. **Fetching the package file**
   - npm: the registry's packument → the version (exact, a dist-tag, or `latest`) → its tarball,
     **checked against the packument's `dist.integrity`, by the strongest of sha512 / sha384 / sha256**;
     sha1 is not accepted, and a mismatch or a version with no usable integrity is refused.
   - GitHub: the release (`latest` or by tag) → its assets → exactly one `*.tgz`; none or several is
     refused with the asset names. An optional token is passed by the host (rate limits, private repos).
   - Every download has a deadline covering the whole transfer, not only the headers, and a size cap.
3. **`inspectPackage(tgz)`** — unpack into a temporary folder beside the plugins folder and read its
   `package.json`: name, version, and a resolvable server entry that exists. For npm, the name and
   version must be the ones asked for. No plugin code is run here.
4. **Ledger writes** — `withLedgerEntry(raw, entry)` / `withoutLedgerEntry(raw, name)` (pure, over the
   RAW parsed value so a hand-written entry the parser would skip is kept, not deleted), and
   `writeLedger(path, value)` through core's atomic JSON write.
5. **`installRuntimePlugin(input, deps)`** — the whole flow: parse → fetch → inspect → host's
   `confirm(plan)` (the host shows name, version, source and asks) → copy the tgz into `plugins/` under
   npm's own file name plus a short hash of its bytes (`scope-name-1.2.3-0123456789ab.tgz`), never over
   an existing file with different bytes → write the ledger; a failed ledger write removes the new file. Returns what it did, including the
   entry it replaced when the name was already installed. Loading the plugin (which RUNS its code)
   stays where it is today, at the host's next start.
6. **`uninstallRuntimePlugin(name, deps)`** — removes the ledger entry; the tgz, cache and data folders
   are left (the host says so).

## Not in this PR

- Checking the tool name against the host's own tools: that needs the plugin's code to run, so it
  stays at load time, where both hosts already refuse a collision.
- The concurrent cold-extraction race raised on #3691 — its own change.
- Two installs racing on one ledger: the write is atomic, so the file is never torn, but the later
  writer wins. Recorded, not solved.

## Verification

- Pure parts: generated inputs in both directions (names, specs, owner/repo/tag, raw ledgers with
  foreign entries), break-verified.
- Fetch / inspect / install: a fake `fetch` serving a packument, a release and real tgz bytes built in
  the test; integrity mismatch, wrong name, missing asset, several assets, size cap, deadline.
- One real run against the npm registry and a GitHub release, by hand, recorded in the PR.
