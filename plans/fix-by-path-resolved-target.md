# Judge a `path` argument by the file it resolves to

## Goal

`presentDocument`, `presentHtml`, the ShapeScript tools, MulmoScript and the quiz tool accept a
path to a file the user already has. The extension was checked on the name that was passed, while the
read or write happened on the file that name resolved to. Check the resolved file as well.

## Rules

1. The resolved file must have one of the tool's extensions.
2. While the agent runs in the Docker sandbox, the resolved file must not be one the sandbox's mounts
   already keep from it: the credential folders in `sensitiveMountPaths.ts` and the host's Claude config.
   Files are compared by identity as well as by name.
3. Another program may change the workspace while a call runs. A read or a write that was checked as being
   inside the workspace must still be inside it when it happens.

## Where

- `packages/core/src/files/byPath.ts`: rules 1 and 3, and an optional `refusesTarget` a host can supply.
  A host that supplies none gets rules 1 and 3 only.
- `server/agent/protectedHostFiles.ts`: the list behind rule 2. `server/utils/files/by-path.ts` applies it.
- `renderShapeScript` reads through the same operations as the other ShapeScript tools.
- `mulmoscript-plugin`'s `resolveStory` takes the same optional `refusesTarget`.
- The `/htmlfile` mount (`server/utils/files/htmlFileMount.ts`) checks the resolved file and serves it
  from the handle it checked.

## Not changed

- A path may still name a file outside the workspace; that is what the argument is for.
- A file deleted between the check and an overwrite can still be created again, as before.
- The operations limited to `artifacts/` already check where a path leads, and are not touched.
- MulmoScript generation: `mulmocast` opens the script, the files it refers to and its outputs by name, so
  rule 3 does not cover them. That is a separate change. Rule 2 is applied to the script here, and rule 1
  with every extension the plugin's tools accept, media included; only session restore requires a script.
- Without the sandbox, rule 2 does not apply: the agent opens those files directly.
