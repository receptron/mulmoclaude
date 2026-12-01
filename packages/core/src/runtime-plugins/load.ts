// Loading one runtime plugin: from an extracted cache directory to its TOOL_DEFINITION and handler.
// The host injects what is its own — the runtime a factory plugin is built with, and the logger —
// so every host that reads the same ledger loads a plugin the same way.
import { createHash } from "node:crypto";
import { closeSync, constants, existsSync, fstatSync, openSync, readFileSync, readSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { PluginRuntime, ToolDefinition } from "gui-chat-protocol";
import { isPluginFactory } from "gui-chat-protocol";
import { isRecord } from "@mulmoclaude/common";
import { isWithinRoot } from "../files/containment.js";
import { resolvesInside } from "./containment.js";
import { extractBytesAtomically, isCacheValid } from "./extract.js";
import type { LedgerEntry } from "./ledger.js";
import { resolveEntrySpecifier, toPackageJson, type PackageJson } from "./packageJson.js";

export interface RuntimePlugin {
  /** npm package name, e.g. `@gui-chat-plugin/weather`. */
  name: string;
  /** Semver string from the tgz's `package.json`. */
  version: string;
  /** Absolute path to the extracted plugin directory, `plugins/.cache/<name>/<version>/<content key>/`
   *  for a ledger entry (the first hex digits of the sha256 of the package file's bytes). */
  cachePath: string;
  /** TOOL_DEFINITION export from the plugin's `dist/index.js`. The
   *  shape matches static plugins, so the same MCP merge / dispatch
   *  path applies. */
  definition: ToolDefinition;
  /** Server-side handler the dispatch route calls. The convention
   *  across @gui-chat-plugin packages is to export it under the same
   *  key as `TOOL_DEFINITION.name` (e.g. weather → `fetchWeather`,
   *  browse → `browse`); we capture it at load time so the dispatch
   *  route doesn't have to re-resolve. The signature follows
   *  gui-chat-protocol's `ToolPluginCore.execute`:
   *  `(context: ToolContext, args) => Promise<ToolResult>` — context
   *  first, args second. `null` means the module shipped a
   *  TOOL_DEFINITION but no matching handler — the dispatch will 500
   *  with a useful message. */
  execute: ((context: unknown, args: unknown) => unknown) | null;
  /** Optional short, URL-safe alias for the OAuth callback route
   *  (#1162). When the plugin's module exports
   *  `OAUTH_CALLBACK_ALIAS = "<alias>"`, the host registers
   *  `/api/plugins/runtime/oauth-callback/<alias>` and forwards
   *  `kind: "oauthCallback"` dispatch args to this plugin. The
   *  package-name-in-path shape was rejected by Spotify Dashboard
   *  because of the percent-encoded `@` / `/` characters, so OAuth
   *  plugins declare a short alias (e.g. `"spotify"`) instead. Null
   *  for non-OAuth plugins. */
  oauthCallbackAlias: string | null;
}

/** The host's logger. Every call carries a data object, so a host can prefix and forward it as is. */
export interface RuntimePluginLogger {
  info: (message: string, data: Record<string, unknown>) => void;
  warn: (message: string, data: Record<string, unknown>) => void;
  error: (message: string, data: Record<string, unknown>) => void;
}

export interface LoadDeps {
  /** The runtime a FACTORY plugin (`export default definePlugin(...)`) is built with. Called only
   *  for a factory module, once per load. */
  runtimeFor: (pkgName: string) => PluginRuntime;
  log: RuntimePluginLogger;
}

/** Where a ledger's tgz files live, and where they are extracted. */
export interface RuntimePluginRoots {
  pluginsDir: string;
  cacheDir: string;
}

const isToolDefinition = (value: unknown): value is ToolDefinition => {
  if (!isRecord(value)) return false;
  return typeof value.name === "string" && typeof value.description === "string";
};

function readPackageJson(cachePath: string, log: RuntimePluginLogger): PackageJson | null {
  const pkgPath = path.join(cachePath, "package.json");
  try {
    const parsed: unknown = JSON.parse(readFileSync(pkgPath, "utf-8"));
    const pkg = toPackageJson(parsed);
    if (!pkg) log.warn("package.json is not an object — skipping", { path: pkgPath });
    return pkg;
  } catch (err) {
    log.warn("package.json read/parse failed", { path: pkgPath, error: String(err) });
    return null;
  }
}

/** Two carrier shapes (#1110 backward compatibility):
 *
 *   1. **Factory** (`export default definePlugin(setup)`) — `mod.default`
 *      is a function. Call it with the plugin's runtime; the return
 *      value carries `TOOL_DEFINITION` and the handler keyed by
 *      `TOOL_DEFINITION.name`. Closure over runtime gives the handler
 *      access to scoped pubsub / files / log without per-call context
 *      threading.
 *   2. **Legacy** (`export const TOOL_DEFINITION = ...; export async
 *      function <name>(context, args) ...`) — `mod.TOOL_DEFINITION` and
 *      `mod[<name>]` directly. Continues to work; existing
 *      @gui-chat-plugin packages don't need to migrate.
 */
function resolveCarrier(name: string, mod: Record<string, unknown>, deps: LoadDeps): { carrier: Record<string, unknown>; usingFactory: boolean } {
  const defaultExport = mod.default;
  if (isPluginFactory(defaultExport)) {
    return { carrier: defaultExport(deps.runtimeFor(name)), usingFactory: true };
  }
  return { carrier: mod, usingFactory: false };
}

/** Callability is the whole of what a dynamically imported export can be
 *  proved to have, so parameters and result stay `unknown` — the loader
 *  never inspects either. */
const isPluginHandler = (value: unknown): value is (...args: unknown[]) => unknown => typeof value === "function";

/** Pull the executable from a carrier. Factory-shape handlers take
 *  `(args)` only (runtime is closed over) so we wrap to discard the
 *  legacy `context` arg the dispatch route passes. Legacy-shape
 *  handlers keep the `(context, args)` signature unchanged. Returns
 *  null when no function is exported under `definition.name` — the
 *  plugin still appears in `tools/list` but dispatch logs + 500s. */
export function resolveExecute(
  carrier: Record<string, unknown>,
  definitionName: string,
  usingFactory: boolean,
): ((context: unknown, args: unknown) => unknown) | null {
  // Own-property guard: a bare `carrier[definitionName]` for a plugin naming its
  // tool `constructor` / `toString` resolves to an Object.prototype function,
  // defeating the `typeof … !== "function"` gate below (#2319).
  const handler = Object.hasOwn(carrier, definitionName) ? carrier[definitionName] : undefined;
  if (!isPluginHandler(handler)) return null;
  if (usingFactory) return (_context, args) => handler(args);
  return handler;
}

/** Read the optional `OAUTH_CALLBACK_ALIAS` named export. Validated
 *  against `^[a-z0-9][a-z0-9-]{0,30}$` — short, lowercase,
 *  URL-friendly, can't be `..` or contain `/`. A bad alias is logged
 *  and ignored (the plugin still loads; just skips the OAuth route
 *  registration). */
const OAUTH_CALLBACK_ALIAS_RE = /^[a-z0-9][a-z0-9-]{0,30}$/;
function resolveOauthCallbackAlias(name: string, mod: Record<string, unknown>, log: RuntimePluginLogger): string | null {
  const raw = mod.OAUTH_CALLBACK_ALIAS;
  if (raw === undefined) return null;
  if (typeof raw !== "string" || !OAUTH_CALLBACK_ALIAS_RE.test(raw)) {
    // eslint-disable-next-line @typescript-eslint/no-base-to-string -- this branch exists BECAUSE `raw` is the wrong shape; echoing whatever it stringifies to is the diagnostic.
    log.warn("OAUTH_CALLBACK_ALIAS export is not a valid alias — ignoring", { name, raw: String(raw) });
    return null;
  }
  return raw;
}

/** Load a plugin from an already-extracted cache directory. Accepts
 *  paths explicitly, so tests don't need a real workspace. Returns
 *  null on any structural failure (missing package.json, missing
 *  TOOL_DEFINITION, broken import); the caller treats nulls as "skip". */
export async function loadPluginFromCacheDir(name: string, version: string, cachePath: string, deps: LoadDeps): Promise<RuntimePlugin | null> {
  const { log } = deps;
  const pkg = readPackageJson(cachePath, log);
  if (!pkg) return null;
  const entrySpec = resolveEntrySpecifier(pkg);
  if (!entrySpec) {
    log.warn("no entry specifier in package.json — skipping", { name });
    return null;
  }
  const entryAbs = path.join(cachePath, entrySpec);
  if (!resolvesInside(entryAbs, cachePath)) {
    log.warn("plugin entry is missing or leads outside its folder — skipping", { name, entrySpec });
    return null;
  }
  try {
    const mod: unknown = await import(pathToFileURL(entryAbs).href);
    if (!isRecord(mod)) {
      log.warn("plugin module namespace is not an object — skipping", { name, entrySpec });
      return null;
    }
    const { carrier, usingFactory } = resolveCarrier(name, mod, deps);
    const definition = carrier.TOOL_DEFINITION;
    if (!isToolDefinition(definition)) {
      log.warn("no TOOL_DEFINITION export — skipping", { name, entrySpec, shape: usingFactory ? "factory" : "legacy" });
      return null;
    }
    const execute = resolveExecute(carrier, definition.name, usingFactory);
    if (!execute) {
      log.warn("no execute handler matching TOOL_DEFINITION.name — dispatch will fail", {
        name,
        expectedExport: definition.name,
        shape: usingFactory ? "factory" : "legacy",
      });
    }
    const oauthCallbackAlias = resolveOauthCallbackAlias(name, mod, log);
    return { name, version, cachePath, definition, execute, oauthCallbackAlias };
  } catch (err) {
    log.error("import failed", { name, entrySpec, error: String(err) });
    return null;
  }
}

/** Lexical anchor: confirm `candidate` resolves inside `base`. Catches
 *  malformed ledger entries (`name` containing `../../etc`) before we
 *  touch the disk. The asset route trusts registry membership, so a
 *  registered cachePath that escaped the base would expose arbitrary
 *  files via the unauthenticated GET — this check is the first
 *  line of defence; `loadPluginFromCacheDir` checks the entry's realpath
 *  after extraction as the symlink-escape backstop. */
export function ensureInsideBase(candidate: string, base: string): boolean {
  return isWithinRoot(path.resolve(base), path.resolve(candidate));
}

/** Make a ledger entry's cache directory ready to load: both of its paths anchored inside their
 *  roots, its tgz present, and the tgz extracted unless a complete extract is already there.
 *  Returns the cache directory, or null (logged) when the entry cannot be loaded. */
// The unpacked copy is keyed by the BYTES of the package file as well as the name and version: a
// host that loads while running would otherwise be handed the module it imported before (an ESM
// import is cached by its URL), and the file name alone is no key — two ledger paths can share a
// basename, and a hand-written entry can have its file's bytes replaced in place. Different bytes
// therefore unpack to a different folder, and a reinstall never has to delete a folder a running host
// may still be serving from. The file is read ONCE, from one handle and to at most the install's limit,
// and that same read is both hashed and unpacked, so what is unpacked is what the key names.
const CACHE_KEY_HEX_LENGTH = 16;
const MAX_PACKAGE_FILE_BYTES = 50 * 1024 * 1024;
const READ_CHUNK_BYTES = 64 * 1024;
// Non-blocking, so a FIFO named in the ledger is refused at open instead of waiting for a writer.
const READ_FLAGS = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0);

function readChunks(fileHandle: number, maxBytes: number): Buffer | null {
  const chunks: Buffer[] = [];
  let received = 0;
  for (;;) {
    const chunk = Buffer.alloc(READ_CHUNK_BYTES);
    const bytesRead = readSync(fileHandle, chunk, 0, READ_CHUNK_BYTES, null);
    if (bytesRead === 0) return Buffer.concat(chunks, received);
    received += bytesRead;
    if (received > maxBytes) return null;
    chunks.push(chunk.subarray(0, bytesRead));
  }
}

/** The package file's bytes, or null when it is not a regular file or grows past the limit while read. */
function readPackageFile(tgzAbs: string): Buffer | null {
  const fileHandle = openSync(tgzAbs, READ_FLAGS);
  try {
    return fstatSync(fileHandle).isFile() ? readChunks(fileHandle, MAX_PACKAGE_FILE_BYTES) : null;
  } finally {
    closeSync(fileHandle);
  }
}

function loggedPackageBytes(tgzAbs: string, entry: LedgerEntry, log: RuntimePluginLogger): Buffer | null {
  try {
    const bytes = readPackageFile(tgzAbs);
    if (bytes === null) log.warn("tgz is not a package file within the size limit — skipping", { name: entry.name, tgz: entry.tgz });
    return bytes;
  } catch (err) {
    log.error("tgz unreadable — skipping", { name: entry.name, tgz: entry.tgz, error: String(err) });
    return null;
  }
}

export function prepareLedgerEntry(entry: LedgerEntry, roots: RuntimePluginRoots, log: RuntimePluginLogger): string | null {
  const tgzAbs = path.join(roots.pluginsDir, entry.tgz);
  const versionDir = path.join(roots.cacheDir, entry.name, entry.version);
  // Anchor checks BEFORE any disk probe (`existsSync` / `realpath`).
  // The ledger has two separate user-controlled fields — `tgz` and
  // (`name`, `version`) — and each joins against a different base.
  // Both must stay inside their respective bases; otherwise even a
  // stat-only probe would touch a path outside the intended roots.
  if (!ensureInsideBase(tgzAbs, roots.pluginsDir)) {
    log.warn("ledger entry tgz escapes plugins root — skipping", { name: entry.name, tgz: entry.tgz });
    return null;
  }
  if (!ensureInsideBase(versionDir, roots.cacheDir)) {
    log.warn("ledger entry escapes plugin cache root — skipping", {
      name: entry.name,
      version: entry.version,
    });
    return null;
  }
  if (!existsSync(tgzAbs)) {
    log.warn("tgz missing — skipping", { name: entry.name, tgz: entry.tgz });
    return null;
  }
  const bytes = loggedPackageBytes(tgzAbs, entry, log);
  if (bytes === null) return null;
  const cachePath = path.join(versionDir, createHash("sha256").update(bytes).digest("hex").slice(0, CACHE_KEY_HEX_LENGTH));
  if (!isCacheValid(cachePath)) {
    try {
      extractBytesAtomically(bytes, cachePath);
      log.info("extracted", { name: entry.name, version: entry.version });
    } catch (err) {
      log.error("extract failed", { name: entry.name, error: String(err) });
      return null;
    }
  }
  return cachePath;
}
