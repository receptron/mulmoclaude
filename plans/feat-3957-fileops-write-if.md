# Give plugins a conditional write, so `data.import` works (#3957)

## Problem

`@gui-chat-plugin/spreadsheet` 6.3.0 writes an imported dataset and its description through
gui-chat-protocol 2.4's optional `FileOps.writeIf`. The host's `makeConfinedFileOps` had none, so
every `data.import` was refused.

## Change

- `server/plugins/conditional-write.ts` (new): the comparison.
- `server/utils/files/directory-lock.ts` (new): the lock.
- `server/plugins/confined-file-ops.ts`: `writeIf`, and `write` / `unlink` take the same lock.
- `packages/core/src/files/byPath.ts`: `createByPathFileOps` takes an optional `inTurn`, and the host passes the lock, since a
  save through `files.byPath` can name the same files.
- `server/agent/mcp-tools/exportShapeScriptUsdz.ts`: the ShapeScript tools' own artifacts adapter writes through
  `makeConfinedFileOps`, so it takes the lock too.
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

- **A folder replaced by another one during a call is refused**, since the lock held is not that folder's; it is checked
  after the wait and right before the rename. A plugin's write goes to the folder its path led to when the call began; a
  by-path save is refused if its path leads elsewhere after the wait. The hash is read from the file about to be replaced,
  not through the path the plugin gave.
- **The by-path lock is taken inside core's write**, where the path is already resolved. Wrapping the write from outside
  resolved it twice, and the two answers could differ.
- **A hash for a missing file is a conflict, and that path never makes a folder.**

## Out of scope

- Writes that do not go through `FileOps`: the file editor's route and the agent's own tools. One that
  lands between the comparison and the rename is overwritten.
- MulmoTerminal, the other host: it passes no `inTurn`, so its by-path saves take no lock.

## Release

`@mulmoclaude/core` must be published before `mulmoclaude`: with an older core, `inTurn` is ignored and by-path saves do
not take the lock.
