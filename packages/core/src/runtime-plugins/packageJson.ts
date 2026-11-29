// Reading a runtime plugin's `package.json`: the fields the loader uses, and the entry point it imports.
import { isRecord } from "@mulmoclaude/common";

export interface PackageJson {
  name?: string | undefined;
  version?: string | undefined;
  /** Left unnarrowed because every legal Node.js `exports` value is
   *  accepted here — string sugar, array fallback chain, condition or
   *  subpath map. `pickExportsTarget` is what discriminates them. */
  exports?: unknown | undefined;
  main?: string | undefined;
  module?: string | undefined;
}

const optionalString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

/** Rebuild the fields the loader reads from arbitrary parsed JSON.
 *  Field-by-field rather than a predicate, so a plugin shipping a
 *  non-string `main` can't reach `path.join` as if it were one.
 *  Returns null when the parsed value isn't an object at all. */
export function toPackageJson(value: unknown): PackageJson | null {
  if (!isRecord(value)) return null;
  return {
    name: optionalString(value.name),
    version: optionalString(value.version),
    exports: value.exports,
    main: optionalString(value.main),
    module: optionalString(value.module),
  };
}

/** Resolve the entry-point path from a plugin's `package.json`. Covers
 *  the four legal `exports` shapes per the Node.js spec, then falls
 *  through to `module` / `main` for legacy packages.
 *
 *  Legal `exports` forms (Node.js docs):
 *    1. String sugar:     `"exports": "./index.js"`
 *    2. Conditional root: `"exports": { "import": "./esm.js", … }`
 *    3. Subpath map:      `"exports": { ".": "./index.js", "./util": "./util.js", … }`
 *    4. Subpath + cond.:  `"exports": { ".": { "import": "./esm.js", "require": "./cjs.js" } }`
 *
 *  Earlier the loader only matched form (4) and fell straight through
 *  to `module` / `main`. Real npm packages using forms (1)-(3) failed
 *  to load (#1077 review). */
export function resolveEntrySpecifier(pkg: PackageJson): string | null {
  const fromExports = resolveExportsField(pkg.exports);
  if (fromExports) return fromExports;
  if (typeof pkg.module === "string") return pkg.module;
  if (typeof pkg.main === "string") return pkg.main;
  return null;
}

function resolveExportsField(exportsField: unknown): string | null {
  // Form 1: top-level string sugar.
  // Form A: array fallback chain (e.g. ["./dist/index.js", "./fallback.js"]).
  // Form 2: conditional root (e.g. `{ import, require, default }`).
  // Form 3 / 4: subpath map keyed by `.` — value can be a string,
  //   array, or condition object (Codex review iter-2 on #1116).
  const root = pickExportsTarget(exportsField);
  if (root) return root;
  if (isRecord(exportsField)) {
    return pickExportsTarget(exportsField["."]);
  }
  return null;
}

/** Walk a Node.js `exports` value and return the first string entry
 *  point this ESM loader can use. Handles every legal target shape:
 *
 *    - string: return it directly.
 *    - array: try each element in order; first resolvable wins.
 *      Per the spec arrays are a fallback chain — Node tries each
 *      until one resolves on disk. We don't probe disk here, so
 *      "first string-or-resolvable-condition" approximates that.
 *    - condition object: prefer `import` (ESM-specific), then
 *      `default` (universal fallback).
 *    - everything else (e.g. only `require`, only nested arrays of
 *      condition objects with no string targets): null. */
function pickExportsTarget(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const resolved = pickExportsTarget(entry);
      if (resolved) return resolved;
    }
    return null;
  }
  if (!isRecord(value)) return null;
  // Condition object — `import` first (the ESM-specific condition
  // match), then `default` (the universal fallback that "always
  // matches" per the Node.js spec).
  const fromImport = pickExportsTarget(value.import);
  if (fromImport) return fromImport;
  return pickExportsTarget(value.default);
}
