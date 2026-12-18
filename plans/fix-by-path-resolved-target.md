# Judge a `path` argument by the file it resolves to

## Goal

`presentDocument`, `presentHtml`, the ShapeScript tools, MulmoScript and the spreadsheet tools accept a
path to a file the user already has. The extension was checked on the name that was passed, while the
read or write happened on the file that name resolved to. Check the resolved file as well.

## Rules

1. The resolved file must have one of the tool's extensions.
2. While the agent runs in the Docker sandbox, the resolved file must not be one the sandbox's mounts
   already keep from it: the credential folders in `sensitiveMountPaths.ts` and the host's Claude config.
   Files are compared by identity as well as by name.
3. An open or a write is tied to the file that was checked.

## Where

- `packages/core/src/files/byPath.ts`: rules 1 and 3, and an optional `refusesTarget` a host can supply.
  A host that supplies none gets rules 1 and 3 only.
- `server/agent/protectedHostFiles.ts`: the list behind rule 2. `server/utils/files/by-path.ts` applies it.
- `renderShapeScript` reads through the same operations as the other ShapeScript tools.
- `mulmoscript-plugin`'s `resolveStory` takes the same optional `refusesTarget`.
- The `/htmlfile` mount checks the resolved file (`server/utils/files/htmlFileTarget.ts`).

## Not changed

- A path may still name a file outside the workspace; that is what the argument is for.
- Without the sandbox, rule 2 does not apply: the agent opens those files directly.
