# chore: harden the launcher's pack-time import check and declare esbuild (#3700)

Follow-up to #3694, from the review of #3697.

## Changes

- `scripts/mulmoclaude/compileServer.mjs`
  - `moduleReferences` walks TypeScript's syntax tree and visits every position that can name a module: import and
    export declarations, `import()` and `require()`. The regex it replaces missed `import(/* comment */ "./x")` and
    counted imports inside strings and comments. `typescript.preProcessFile` was tried first and also misses
    `export * as ns from` and template-literal `import()`. Enumerating the positions, rather than the forms a
    scanner happens to know, is what closes that class.
  - A relative specifier built at run time (`import(\`./${name}.js\`)`, `"./" + x`) is reported, because nothing
static can follow it. A fully dynamic one (`import(url)`, as the runtime plugin loader uses) is out of scope.
  - `findUnresolvedImports(root, entries)` rejects a target outside `root` once symlinks resolve: it resolves on the
    publish machine but is not in the tarball.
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
