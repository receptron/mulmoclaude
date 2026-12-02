// Runtime plugin loader (#1043 C-2).
//
// At server boot:
//   1. Read the install ledger (`plugins/plugins.json`).
//   2. For each entry, ensure the tgz is extracted to
//      `plugins/.cache/<name>/<version>/<content key>/` (cache hit = skip).
//   3. Dynamic-import the plugin's `dist/index.js` to pull out
//      `TOOL_DEFINITION`. The plugin module is bundled (per the
//      contract documented in `docs/plugin-development.md`) so its
//      bare imports resolve against the on-disk chunk siblings, not
//      against a non-existent `node_modules/` underneath the cache.
//
// The loading itself lives in `@mulmoclaude/core/runtime-plugins`, shared with every host that reads
// the same workspace ledger; this file supplies what is MulmoClaude's own — the workspace paths, the
// logger, and the stub runtime a definition-only load builds factory plugins with.
//
// This module is called from BOTH the parent server (`server/index.ts`)
// and the spawned MCP child (`server/agent/mcp-server.ts`) — they share
// the cache, so the second call is fast (no re-extract).
//
// Failures don't abort boot. A bad ledger entry, missing tgz, or a
// definition that fails to import gets logged and skipped; healthy
// plugins still load.

import type { PluginRuntime } from "gui-chat-protocol";
import {
  loadPluginFromCacheDir as loadFromCacheDir,
  prepareLedgerEntry,
  type RuntimePlugin,
  type RuntimePluginLogger,
} from "@mulmoclaude/core/runtime-plugins";
import type { MulmoclaudeRuntime } from "../notifier/runtime-api.js";
import { WORKSPACE_PATHS } from "../workspace/paths.js";
import { readLedger } from "../utils/files/plugins-io.js";
import { log } from "../system/logger/index.js";
import { installedPluginMemo } from "./installedPluginMemo.js";

const LOG_PREFIX = "plugins/runtime";

const runtimeLog: RuntimePluginLogger = {
  info: (message, data) => log.info(LOG_PREFIX, message, data),
  warn: (message, data) => log.warn(LOG_PREFIX, message, data),
  error: (message, data) => log.error(LOG_PREFIX, message, data),
};

/** Optional per-plugin runtime factory (#1110). When provided, plugins
 *  whose `dist/index.js` exports a factory via `export default
 *  definePlugin(...)` get the constructed runtime injected at load
 *  time. When omitted, factory plugins are loaded with a stub runtime
 *  whose handler call throws — fine for the MCP child process which
 *  only needs `TOOL_DEFINITION` for `tools/list`; not OK for the
 *  parent server which actually invokes the handler. The parent
 *  always passes `runtimeFactory`; the child does not. */
export interface LoaderDeps {
  runtimeFactory?: (pkgName: string) => PluginRuntime;
}

/** Naming the operation in the message is what lets a plugin author
 *  tell "the host is a definition-only loader" apart from a bug in
 *  their own setup code. */
const unavailable = (name: string, operation: string) => (): never => {
  throw new Error(`plugin/${name}: runtime.${operation} unavailable in this process (definition-only load)`);
};

function makeStubFileOps(name: string): MulmoclaudeRuntime["files"]["data"] {
  return {
    read: unavailable(name, "files.read"),
    readBytes: unavailable(name, "files.readBytes"),
    write: unavailable(name, "files.write"),
    readDir: unavailable(name, "files.readDir"),
    stat: unavailable(name, "files.stat"),
    exists: unavailable(name, "files.exists"),
    unlink: unavailable(name, "files.unlink"),
  };
}

function makeStubNotifier(name: string): MulmoclaudeRuntime["notifier"] {
  return {
    publish: unavailable(name, "notifier.publish"),
    update: unavailable(name, "notifier.update"),
    clear: unavailable(name, "notifier.clear"),
    get: unavailable(name, "notifier.get"),
  };
}

/** Stub runtime — the factory pattern requires SOME runtime to call,
 *  even if we only care about extracting `TOOL_DEFINITION`. Methods
 *  throw rather than silently no-op so a plugin that mistakenly does
 *  I/O at setup time fails loudly during boot instead of at first
 *  call.
 *
 *  Two host extensions (`tasks`, `chat` — Phase 1 of the Encore plan)
 *  are also stubbed here so plugins that destructure `runtime as
 *  MulmoclaudeRuntime` and call `tasks.register(...)` at setup time
 *  don't crash the definition-only load (e.g. the MCP child
 *  extracting `tools/list`). `tasks.register` is a SILENT no-op
 *  because tick registration is parent-only by design — the child
 *  process has no task manager to register against. `chat.start`
 *  matches the throw pattern of `fetch` / `files`, since starting a
 *  chat is a parent-only side effect a plugin should never trigger
 *  at setup time.
 *
 *  Typed as the full `MulmoclaudeRuntime` so the compiler — not a
 *  reviewer — notices when the real runtime grows a member the stub
 *  lacks (`files.artifacts` and `notifier.update` / `.get` had each
 *  drifted out of it, surfacing to plugins as `undefined`). */
function makeStubRuntime(name: string): MulmoclaudeRuntime {
  const fileOps = makeStubFileOps(name);
  const noop = () => undefined;
  return {
    pubsub: { publish: noop },
    locale: "en",
    files: { data: fileOps, config: fileOps, artifacts: fileOps },
    log: { debug: noop, info: noop, warn: noop, error: noop },
    fetch: unavailable(name, "fetch"),
    fetchJson: unavailable(name, "fetchJson"),
    notifier: makeStubNotifier(name),
    // Silent no-op: definition-only loads (MCP child) shouldn't fail
    // just because the plugin declared a tick at setup time.
    tasks: { register: noop },
    chat: { start: unavailable(name, "chat.start") },
  };
}

/** Load a plugin from an already-extracted cache directory, with this host's logger and — when no
 *  `runtimeFactory` is given — the stub runtime. Returns null on any structural failure; the caller
 *  treats nulls as "skip". */
export function loadPluginFromCacheDir(name: string, version: string, cachePath: string, deps: LoaderDeps = {}): Promise<RuntimePlugin | null> {
  const { runtimeFactory } = deps;
  const runtimeFor = (pkgName: string): PluginRuntime => (runtimeFactory ? runtimeFactory(pkgName) : makeStubRuntime(pkgName));
  return loadFromCacheDir(name, version, cachePath, { runtimeFor, log: runtimeLog });
}

/** Read the ledger and load every healthy plugin. Returns the loaded
 *  set; failures are logged and silently skipped (see module
 *  comment).
 *
 *  Pass `deps.runtimeFactory` from the parent server so factory-shape
 *  plugins (`export default definePlugin(...)`) get a real runtime.
 *  The MCP child can call without deps — its only consumer is
 *  `tools/list` which needs `TOOL_DEFINITION` only. */
export async function loadRuntimePlugins(deps: LoaderDeps = {}): Promise<RuntimePlugin[]> {
  const entries = readLedger();
  const roots = { pluginsDir: WORKSPACE_PATHS.plugins, cacheDir: WORKSPACE_PATHS.pluginCache };
  const loaded: RuntimePlugin[] = [];
  const current = new Set<string>();
  for (const entry of entries) {
    const cachePath = prepareLedgerEntry(entry, roots, runtimeLog);
    if (cachePath !== null) current.add(cachePath);
    const plugin =
      cachePath === null ? null : await installedPluginMemo.load(cachePath, () => loadPluginFromCacheDir(entry.name, entry.version, cachePath, deps));
    if (plugin) loaded.push(plugin);
  }
  installedPluginMemo.retainOnly(current);
  installedPluginMemo.setInstalled(loaded.map((plugin) => plugin.name));
  if (entries.length > 0) log.info(LOG_PREFIX, "loaded", { requested: entries.length, succeeded: loaded.length });
  return loaded;
}
