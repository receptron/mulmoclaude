// Transpile the launcher's packaged copy of server/ and src/ from TypeScript to
// JS in place, so npm users start the server with plain node instead of tsx.
//
// In place, not into an outDir: the server locates prompts, package.json and
// server/build/*.mjs relative to import.meta.url, and every relative import
// already names the `.js` file, so a sibling `.js` keeps both working unchanged.

import { build } from "esbuild";
import typescript from "typescript";
import { readdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const LAUNCHER_MANIFEST = new URL("../../packages/mulmoclaude/package.json", import.meta.url);

/** esbuild target for the lowest node the launcher's `engines` admits, e.g. `node24.15.0`. */
export function nodeTargetFor(enginesRange) {
  const floor = /\d[\d.]*/
    .exec(enginesRange ?? "")?.[0]
    .split(".")
    .filter((part) => part !== "")
    .join(".");
  if (!floor) throw new Error(`no node version in engines range: ${enginesRange}`);
  return `node${floor}`;
}

const NODE_TARGET = nodeTargetFor(JSON.parse(readFileSync(LAUNCHER_MANIFEST, "utf8")).engines?.node);

const isTsSource = (file) => file.endsWith(".ts") && !file.endsWith(".d.ts");

// A directory does not count: ESM resolution never looks for an index file.
const isFile = (target) => statSync(target, { throwIfNoEntry: false })?.isFile() === true;

/** Every `.ts` (not `.d.ts`) file under `dir`, recursively, as absolute paths. */
export function listTsSources(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && isTsSource(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

/**
 * Transpile every `.ts` under `dirs` to a `.js` beside it, then delete the `.ts`.
 * No bundling and no type information: safe because server/tsconfig.json sets
 * `isolatedModules`. `tsconfigRaw` pins the options so a tsconfig.json found by
 * walking up from the copy cannot change the output.
 */
export async function compileInPlace(rootDir, dirs) {
  const sources = dirs.flatMap((dir) => listTsSources(path.join(rootDir, dir)));
  await build({
    entryPoints: sources,
    outdir: rootDir,
    outbase: rootDir,
    bundle: false,
    format: "esm",
    platform: "node",
    target: NODE_TARGET,
    tsconfigRaw: {},
    logLevel: "warning",
  });
  sources.forEach((source) => rmSync(source));
  return sources.length;
}

const isRelative = (specifier) => specifier.startsWith("./") || specifier.startsWith("../");

/** The argument of `import(...)` / `require(...)`, or null for any other node. */
function loaderArgument(node) {
  if (!typescript.isCallExpression(node) || node.arguments.length === 0) return null;
  const callee = node.expression;
  const isLoader = callee.kind === typescript.SyntaxKind.ImportKeyword || (typescript.isIdentifier(callee) && callee.text === "require");
  return isLoader ? node.arguments[0] : null;
}

/** The leading literal text of a template or `+` chain: what a computed specifier is known to start with. */
function leadingText(node) {
  if (typescript.isTemplateExpression(node)) return node.head.text;
  if (typescript.isBinaryExpression(node) && node.operatorToken.kind === typescript.SyntaxKind.PlusToken) return leadingText(node.left);
  return typescript.isStringLiteralLike(node) ? node.text : "";
}

/** Every module reference in `code`, as `{ specifier, computed }`: each place a module can be named — import and
 *  export declarations, `import()` and `require()` — read from TypeScript's syntax tree, so strings and comments
 *  never count. `computed` marks a specifier built at run time, whose target no static check can know. */
export function moduleReferences(code) {
  const sourceFile = typescript.createSourceFile("module.ts", code, typescript.ScriptTarget.Latest, true);
  const references = [];
  const visit = (node) => {
    const named = (typescript.isImportDeclaration(node) || typescript.isExportDeclaration(node)) && node.moduleSpecifier;
    const argument = named ? node.moduleSpecifier : loaderArgument(node);
    if (argument && typescript.isStringLiteralLike(argument)) {
      // `start`/`end` bound the literal's text inside its quotes, for a rewrite that touches nothing else.
      references.push({ specifier: argument.text, computed: false, start: argument.getStart(sourceFile) + 1, end: argument.getEnd() - 1 });
    } else if (argument) references.push({ specifier: argument.getText(sourceFile), computed: true, leading: leadingText(argument) });
    typescript.forEachChild(node, visit);
  };
  visit(sourceFile);
  return references;
}

/** The literal relative specifiers `code` imports, re-exports or dynamically imports. */
export function relativeSpecifiers(code) {
  return moduleReferences(code)
    .filter(({ specifier, computed }) => !computed && isRelative(specifier))
    .map(({ specifier }) => specifier);
}

/** Relative specifiers built at run time (`import(\`./${name}.js\`)`): the pack check cannot follow them, so it reports them. */
export function computedRelativeSpecifiers(code) {
  return moduleReferences(code)
    .filter(({ computed, leading }) => computed && isRelative(leading))
    .map(({ specifier }) => specifier);
}

// What plain node loads from a relative specifier without an import attribute.
const LOADABLE_EXTENSIONS = new Set([".js", ".mjs", ".cjs"]);

// Each path segment must exist under exactly this name: a case-insensitive
// publish machine resolves `./Foo.js` to `foo.js`, a Linux install does not.
function namesFileExactly(fromDir, specifier) {
  const target = specifier.split("/").reduce((dir, segment) => {
    if (dir === null) return null;
    if (segment === "." || segment === "..") return path.resolve(dir, segment);
    return namesIn(dir).includes(segment) ? path.join(dir, segment) : null;
  }, fromDir);
  return target !== null && isFile(target);
}

function namesIn(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

/** Whether plain node can load `specifier` from a module in `fromDir`. */
export function isLoadableImport(fromDir, specifier) {
  return LOADABLE_EXTENSIONS.has(path.extname(specifier)) && namesFileExactly(fromDir, specifier);
}

const isInside = (root, target) => target === root || target.startsWith(`${root}${path.sep}`);

/** Whether `specifier` from a module in `fromDir` names a loadable file that lies inside `root` once symlinks resolve:
 *  a target outside it is not in the package, however well it resolves on the publish machine. */
function loadsFromPackage(root, fromDir, specifier) {
  return isLoadableImport(fromDir, specifier) && isInside(realpathSync(root), realpathSync(path.resolve(fromDir, specifier)));
}

/**
 * Follow relative imports from `entries` and return every one plain node cannot
 * load from the package at `root`, as `{ importer, specifier }`: a missing file,
 * a name whose case differs from the file on disk, a target that is not
 * `.js`/`.mjs`/`.cjs`, a target outside `root`, or a relative specifier built at
 * run time. A `.js` import whose only target is a deleted `.ts` shows up here,
 * including behind a lazy `import()` that booting the server would not reach.
 */
export function findUnresolvedImports(root, entries) {
  const seen = new Set();
  const unresolved = [];
  const queue = entries.map((entry) => path.resolve(entry));
  while (queue.length > 0) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    const code = readFileSync(file, "utf8");
    relativeSpecifiers(code).forEach((specifier) => {
      if (loadsFromPackage(root, path.dirname(file), specifier)) queue.push(path.resolve(path.dirname(file), specifier));
      else unresolved.push({ importer: file, specifier });
    });
    computedRelativeSpecifiers(code).forEach((specifier) => unresolved.push({ importer: file, specifier }));
  }
  return unresolved;
}
