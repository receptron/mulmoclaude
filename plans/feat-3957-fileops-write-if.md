# Give plugins a conditional write, so `data.import` works (#3957)

## Problem

`@gui-chat-plugin/spreadsheet` 6.3.0 writes an imported dataset and its description through
gui-chat-protocol 2.4's optional `FileOps.writeIf`. The host's `makeConfinedFileOps` had none, so
every `data.import` was refused.

## Change

- `server/plugins/conditional-write.ts` (new): the comparison.
- `server/utils/files/directory-lock.ts` (new): the lock.
- `server/plugins/confined-file-ops.ts`: `writeIf`, and `write` / `unlink` take the same lock.
- `server/utils/files/by-path.ts`: a save through `files.byPath` takes it too, since it can name the same files.
- `server/plugins/spreadsheet-call.ts`: `reportingChanges` also reports `writeIf`, so an imported
  file is announced, and a call that fails after storing the data file names it.

## Decisions

- **The lock is per directory, by dev + ino.** The protocol wants two keys that name the same file to
  be one key. Which names those are depends on the file system (case, Unicode form, trailing dots),
  so the lock does not try to compute it from the name.
- **A symlink at the path**: `"absent"` loses, and a hash is refused with an ordinary error. Reads
  follow a link and writes replace it, so the hash compared would be another file's.
- **`"absent"` still writes through a staging file and a rename**, not an exclusive create, so a
  crash cannot leave a half-written file under the final name.

- **A path that leads to another folder after waiting for the lock is refused**, since the lock held is not that
  folder's. The hash is read from the file about to be replaced, not through the path the plugin gave.
- **A hash for a missing file is a conflict before any folder is made.**

## Out of scope

- Writes that do not go through `FileOps`: the file editor's route and the agent's own tools. One that
  lands between the comparison and the rename is overwritten.
- MulmoTerminal, the other host, and `createByPathFileOps` in core, which it shares: the lock is this host's.
