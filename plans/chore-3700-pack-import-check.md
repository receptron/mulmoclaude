# chore: harden the launcher's pack-time import check and declare esbuild (#3700)

Follow-up to #3694, from the review of #3697.

## Changes

- `scripts/mulmoclaude/compileServer.mjs`
  - `relativeSpecifiers` reads with `typescript.preProcessFile`, the scanner `scripts/lib/pluginExternals.ts` uses.
    The regex it replaces missed `import(/* comment */ "./x")` and counted imports inside strings and comments.
  - `isLoadableImport`: a target is loadable only when it is `.js`/`.mjs`/`.cjs` and every path segment exists under
    exactly that name. A JSON import (which needs an import attribute) or a wrong-case path that a case-insensitive
    publish machine would accept now fails the pack. `findUnresolvedImports` uses it.
- Root `package.json`: `esbuild` as a devDependency, so a declaration rather than hoisting decides the compiler.
- `docs/shared-utils.md`: catalog entry for the helpers.

## Not changed

- No source maps in the package (decided not needed).
- Bare deep imports (`pkg/sub/path`) are not resolved by the check.

## Verify

- `test/scripts/mulmoclaude/test_compileServer.ts`: both directions for the scanner and `isLoadableImport`; turning off
  the case check or the extension check turns it red.
- `node scripts/mulmoclaude/tarball.mjs`: the real pack passes the stricter check and boots.
