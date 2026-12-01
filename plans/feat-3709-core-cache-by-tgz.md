# feat: core runtime-plugins keys the unpacked cache by the package file (#3709)

Part of receptron/mulmoterminal#3714 (C1: load plugins dynamically, without a restart).

## Problem

An entry used to unpack to `plugins/.cache/<name>/<version>/`, and its server entry was imported by `file://` URL. Node caches ESM by URL, so a host that reloads the ledger while running would get the old module back after a same-version reinstall with new bytes. That is every try in a plugin author's loop. `installRuntimePlugin` also deleted `<name>/<version>/` on such a replacement (`dropStaleCache`), which would pull files out from under a host still serving them.

## Change

- `prepareLedgerEntry` unpacks to `plugins/.cache/<name>/<version>/<content key>/`. The key is the full sha256 of the package file's bytes, in hex. Review round 3: the first 16 digits were not collision-free, and a marker hit would reuse the wrong bytes.
  - Different bytes get a different folder, so the server entry the host imports has a new `file://` URL. Browser View URLs are not covered: hosts build them from the name and version (`assetBase`), so a same-version reinstall keeps the old View URL. Giving those a new URL is the hosts' part (receptron/mulmoterminal#3714, step 4).
  - Review round 1: the first version keyed by the `tgz` basename. Two ledger paths can share a basename, and a hand-written entry's file can be replaced in place, so a name is not a key.
  - A `tgz` that is not a regular file within the limit is skipped with a log line.
  - Review round 2: the file is read once, from one non-blocking handle and bounded to the limit, and those bytes are both hashed and unpacked (`tar -xzf -`). A file swapped or grown after a check is therefore neither read past the limit nor unpacked under another file's key.
  - Review round 2: `extractBytesAtomically` unpacks into a unique sibling, writes the marker, and renames it into place (`publishStaged`). A complete folder already there (another host won) is kept. Review round 3: nothing at the destination is ever removed. Replacing a marker-less folder raced with another host publishing a complete one. Since every folder is completed before it is renamed in, the destination is never partial in this layout, and a marker-less one is refused and logged. Two hosts on one workspace no longer see each other's partial tree.
- `dropStaleCache` is removed from `installRuntimePlugin`. Nothing has to be deleted for the next load to see new bytes. A replaced version's old folder stays, as an uninstalled plugin's already does.
- Hosts use `plugin.cachePath` as returned, so nothing else changes: MulmoClaude's asset route and dev loader, and MulmoTerminal's routes.
  - An existing cache in the old layout is no longer read.
  - The next start unpacks each entry once into the new folder.
- Docs: `docs/plugin-runtime.md`, the `cachePath` doc comment, and the host loader's header comment.

## Tests

- `test_prepare_ledger_entry.ts`:
  - The new location.
  - Different bytes of one version get different folders.
  - One basename in two subfolders, or a file replaced in place, gets new folders.
  - A `tgz` that is not a file is refused.
- `test_install_safety.ts`:
  - The dropStaleCache cases are replaced. A same-version replacement writes a second file with its own folder and leaves the first folder alone.
  - An install never deletes an unpacked copy in either layout.
- Break-verified, each turning a test red:
  - keying by name and version only;
  - keying by basename;
  - accepting a non-file;
  - an install that deletes the version folder;
  - an unbounded read;
  - a blocking open (a FIFO hangs);
  - not keeping the winner in `publishStaged`.
  - Unpacking straight into the destination (the old non-atomic way) is caught by the six-process test in 2 of 3 runs. It is a race, so the test catches it probabilistically.
