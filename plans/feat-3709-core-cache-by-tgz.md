# feat: core runtime-plugins keys the unpacked cache by the package file (#3709)

Part of receptron/mulmoterminal#3714 (C1: load plugins dynamically, without a restart).

## Problem

An entry used to unpack to `plugins/.cache/<name>/<version>/`, and its server entry was imported by `file://` URL. Node caches ESM by URL, so a host that reloads the ledger while running would get the old module back after a same-version reinstall with new bytes. That is every try in a plugin author's loop. `installRuntimePlugin` also deleted `<name>/<version>/` on such a replacement (`dropStaleCache`), which would pull files out from under a host still serving them.

## Change

- `prepareLedgerEntry` unpacks to `plugins/.cache/<name>/<version>/<tgz stem>/`, the ledger's `tgz` basename without `.tgz`.
  - An installed file's name carries a hash of its bytes, so different bytes get a different folder and new module URLs.
  - A `tgz` whose stem is empty, `.` or `..` is skipped with a log line, before anything touches the disk.
- `dropStaleCache` is removed from `installRuntimePlugin`. Nothing has to be deleted for the next load to see new bytes. A replaced version's old folder stays, as an uninstalled plugin's already does.
- Hosts use `plugin.cachePath` as returned, so nothing else changes: MulmoClaude's asset route and dev loader, and MulmoTerminal's routes.
  - An existing cache in the old layout is no longer read.
  - The next start unpacks each entry once into the new folder.
- Docs: `docs/plugin-runtime.md`, the `cachePath` doc comment, and the host loader's header comment.

## Tests

- `test_prepare_ledger_entry.ts`:
  - The new location.
  - Two files of one version unpack to two folders.
  - A `tgz` naming no file (`""`, `.tgz`, `.`, `..`, `sub/..`) is refused.
- `test_install_safety.ts`:
  - The dropStaleCache cases are replaced. A same-version replacement writes a second file with its own folder and leaves the first folder alone.
  - An install never deletes an unpacked copy in either layout.
- Break-verified, each turning a test red:
  - keying by name and version only;
  - accepting dot stems;
  - an install that deletes the version folder.
