# Keep the host's workspace writes inside the workspace

## Problem

The host builds a path under the workspace and then writes, appends, copies or deletes there. Nothing checked where the
folders on that path lead, so a folder linked to another place sent the operation there. `artifacts/`, collections and
the image and attachment stores already refuse this; skills, accounting, sessions, documents, roles, feeds and the boot
sync did not.

## Approach

- One rule in `@mulmoclaude/core/files` (`workspaceBoundary.ts`): a path named inside the workspace must lead inside it.
  The host configures the workspace root once, and the rule is enforced only while the agent runs in the Docker sandbox.
  A host that configures nothing (MulmoTerminal) sees no change.
- `writeFileAtomic` / `writeFileAtomicSync` apply it themselves, so every store that uses them is covered. They verify the
  staging file is inside before writing any byte, through the helpers `confined-file-ops.ts` uses.
- `appendFileAtPath`, `createFileAtPath`, `writeFileAtPath`, `copyFileAtPath` and `readTextAtPath` (the last two with a sync
  twin) do the same for the other shapes. With the rule off each is the plain `node:fs` call it replaced.
- A link in the file's own place: a write or copy replaces the link, an append follows it when it leads inside and is
  refused otherwise.
- A staging name leaves out a file name too long to carry the suffix, so a long record id still exports and imports.
- `workspaceEntryPath` gives `unlink` / `rm` / `rename` a path whose folders are already resolved and checked;
  `workspaceFolderPath` does it for `mkdir`, where the folder itself must lead inside too.
- A caller that changes several places resolves all of them before the first change, so a refusal leaves nothing half done:
  feed and collection deletion, collection import (the active copy and the seed included), saving the custom directories,
  and accounting entries, whose journal is append-only (`assertAppendableAtPath`). An export is built beside the previous
  one and swapped in when it is complete.
- A model download writes to a file of its own and removes it on failure; one abandoned by a dead process is swept later.
- `openWorkspace()` binds the rule, learns whether Docker is there, and only then sets the workspace up. A folder linked out,
  or to nothing, costs its own setup step and an error line, not the start.
- `@mulmobridge/chat-service` must not import core, so the host hands it the writer for its state files (`writeStateFile`).

## Not covered

- Without the Docker sandbox the rule is off: the agent reaches the same files itself.
- `unlink`, `rm`, `rename` and `mkdir` are check-then-use. Node has no `openat`.
- `@mulmoclaude/accounting-plugin` uses the new core exports, so it needs its own release after core and before the launcher.
- MulmoScript generation, its outputs, downloads and references: a separate change.
- Reading a skill through a linked folder still works; only changing it is refused.
