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
- `appendFileAtPath`, `createFileAtPath`, `copyFileAtPathSync` and `readTextAtPathSync` do the same for the other shapes.
- A staging name leaves out a file name too long to carry the suffix, so a long record id still exports and imports.
- `workspaceEntryPath` gives `unlink` / `rm` / `rename` / `mkdir` a path whose folders are already resolved and checked.
- The Docker check runs before `initWorkspace()`, so the rule is right from the first write. A linked folder costs its own
  setup step and an error line, not the start.

## Not covered

- Without the Docker sandbox the rule is off: the agent reaches the same files itself.
- `unlink`, `rm`, `rename` and `mkdir` are check-then-use. Node has no `openat`.
- MulmoScript generation, its outputs, downloads and references: a separate change.
- Reading a skill through a linked folder still works; only changing it is refused.
