# Keep the host's workspace writes inside the workspace

## Problem

The host builds a path under the workspace and then writes, appends, copies or deletes there. Nothing checked where the
folders on that path lead, so a folder linked to another place sent the operation there. `artifacts/`, collections and
the image and attachment stores already refuse this; skills, accounting, sessions, documents, roles, feeds and the boot
sync did not.

## Approach

- One rule in `@mulmoclaude/core/files` (`workspaceBoundary.ts`): a path named inside the workspace must lead inside it.
  The host configures the workspace root once, and the rule is enforced only while the agent runs in the Docker sandbox.
  A host that configures nothing (MulmoTerminal) gets no workspace-boundary refusals (the collection layout checks still apply); the other changes below reach it too: registry
  import/export, collection delete and its lock, calendar push, feed refresh, model downloads, accounting appends, and
  folder copies that leave copied folders writable by their owner.
- `writeFileAtomic` / `writeFileAtomicSync` apply it themselves, so every store that uses them is covered. They verify the
  staging file is inside before writing any byte, through the helpers `confined-file-ops.ts` uses.
- `appendFileAtPath`, `createFileAtPath`, `writeFileAtPath`, `copyFileAtPath` and `readTextAtPath` (the last two with a sync
  twin) do the same for the other shapes. With the rule off each is the plain `node:fs` call it replaced.
- A link in the file's own place: a write or copy replaces the link, an append follows it when it leads inside and is
  refused otherwise.
- A staging name leaves out a file name too long to carry the suffix, so a long record id still exports and imports.
- `workspaceEntryPath` gives `unlink` / `rm` / `rename` a path whose folders are already resolved and checked;
  `workspaceFolderPath` does it for `mkdir`, where the folder itself must lead inside too.
- A caller that changes several places resolves all of them before the first change, and each again right before its own
  (archiving or filling can take long), so a place refused at the start leaves nothing half done:
  feed, collection, custom-view and session deletion, collection import (the active copy and the seed included), saving the
  custom directories, and accounting entries, whose journal is append-only (`assertAppendableAtPath`). A journal day or topic
  merge whose folders are refused is skipped and tried again on the next pass.
- An export and an import are built beside the previous folder and swapped in when complete (`replaceDir`). A failure
  before the swap, or of it, keeps the previous one; after it the new one is in place. One cut short by a crash is put back on
  the next run when it can be; one that cannot is logged and left aside. Each runs one at a time per workspace. A fresh import takes its active folder before it installs anything, and keeps a folder that
  appeared while it ran unless it is empty, and a record created beside it (a writer that accepts an existing folder can still write into it before the import does), and "no records" means a folder that is not there, not one that could not be read (`listOrEmpty`).
- What records that work was done is checked before the work: feed state before a fetch or an agent run, calendar state before
  a push or a pull. A push also stops when the records cannot be reached, since a record it does not see is deleted in Google. A feed whose records are refused reports it and keeps its cursor.
- A model download writes to a file of its own, and on failure removes it and ends the request; one abandoned by a dead
  process is swept later. A file whose folder was moved away while it downloaded stays where the folder went.
- `openWorkspace()` binds the rule, learns whether Docker is there, and only then sets the workspace up (its root folder itself is
  created earlier, when the module loads). A folder linked out,
  or to nothing, costs its own setup step and an error line, not the start.
- `@mulmobridge/chat-service` must not import core, so the host hands it the writer for its state files (`writeStateFile`).

## Not covered

- Without the Docker sandbox the rule is off: the agent reaches the same files itself.
- `unlink`, `rm`, `rename` and `mkdir` are check-then-use. Node has no `openat`.
- A folder a replacement filled, left by a crash, is not removed by a later run: every run fills one of its own under a unique name and removes only that, so nothing another run or another collection keeps beside the folder is taken. They are left for the user.
- A folder another writer moves or replaces while an operation fills, archives or publishes it is not detected: a tree copy, an
  export or import staging folder, a new skill, a preset copy or a collection's archive can then end up partial or elsewhere.
  Guarding that needs every step to work on an open folder rather than a path, which is the same missing `openat`.
- `@mulmoclaude/accounting-plugin` uses the new core exports, so it needs its own release after core and before the launcher.
- MulmoScript generation, its outputs, downloads and references: a separate change.
- Runtime-plugin installation, extraction and its ledger lock under `plugins/`: the sandbox mounts `plugins/` read-only (only `plugins/src` is writable, and none of these use it), so it cannot plant a link there. Only the final package and ledger writes go through the atomic helpers.
- Collection ownership beyond the check added here, all losing the same data on `main` (compared fixture by fixture): a collection hidden by a same-named user or feed collection; installations set aside by an interrupted swap, for delete and export; an unreadable schema; a removed file inside another collection's records folder (ingest state, a database); another collection's schema changed while a delete waits; `writeCollectionExport` called without `keep`; a database named `RESTORE.md`; a project collection named `catalog`.
- Collection rules that predate this change and are not about the workspace rule: a template folder renamed only in letter case, a database-backed schema after import, and large session-log appends made at once.
- Reading a skill through a linked folder still works; only changing it is refused.

## Rules no test fails without

- The order in which a delete removes set-aside copies.
- A rename refused with `EPERM` on POSIX when no folder is at the name.
- The calendar pull preflight; the same refusal is tested through a push.
- The agent's removal of its run files, and the reference folder list's parent folder.
