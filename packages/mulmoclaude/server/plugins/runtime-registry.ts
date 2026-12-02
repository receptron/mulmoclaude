// In-process registry of runtime-loaded plugins (#1043 C-2).
//
// `loadRuntimePlugins()` produces a list of `RuntimePlugin`s; this
// module owns the singleton view of "what's registered right now" and
// wires the collision policy:
//
//   1. Static plugins (`PLUGIN_DEFS` from `plugin-names.ts`) win every
//      collision — built-ins cannot be shadowed.
//   2. Among runtime plugins, first-loaded wins on duplicate tool name.
//
// Both processes (parent server, spawned MCP child) hold their own
// in-memory copy. They read the same ledger / cache so the contents
// match without IPC.

import type { ToolDefinition } from "gui-chat-protocol";
import type { RuntimePlugin } from "@mulmoclaude/core/runtime-plugins";
import { log } from "../system/logger/index.js";

const LOG_PREFIX = "plugins/registry";

let registry: RuntimePlugin[] = [];
let toolNameIndex = new Map<string, RuntimePlugin>();
let oauthAliasIndex = new Map<string, RuntimePlugin>();
// Plugins a later registration dropped (#3703: the ledger read again while the server runs). A turn
// that started before the drop still lists them — its MCP server read the ledger at spawn — so its
// calls must keep reaching them. New turns no longer list them. A plugin's setup cannot be undone
// anyway, so keeping it callable until restart frees nothing that is not already held.
const retiredByName = new Map<string, RuntimePlugin>();

export interface RegisterResult {
  /** Plugins that landed in the registry. */
  registered: RuntimePlugin[];
  /** Plugins skipped because their tool name collides with a static
   *  built-in or an earlier-loaded runtime plugin. */
  collisions: { plugin: RuntimePlugin; reason: "static" | "runtime"; existingTool: string }[];
  /** OAuth callback aliases dropped because two plugins claim the
   *  same one. The first-registered plugin keeps the alias; later
   *  collisions are logged and skipped (the plugin itself still
   *  loads — only its OAuth route is unavailable). */
  oauthAliasCollisions: { plugin: RuntimePlugin; alias: string; existingPlugin: string }[];
}

/** Replace the registry with the given runtime plugins, applying the
 *  collision policy described at the top of the file. Static names
 *  are passed in by the caller (parent server / MCP child) because
 *  the static set differs slightly between contexts (mcp tools vs.
 *  plugin-names PLUGIN_DEFS). */
export function registerRuntimePlugins(staticToolNames: ReadonlySet<string>, plugins: readonly RuntimePlugin[]): RegisterResult {
  const registered: RuntimePlugin[] = [];
  const collisions: RegisterResult["collisions"] = [];
  const oauthAliasCollisions: RegisterResult["oauthAliasCollisions"] = [];
  const seen = new Map<string, RuntimePlugin>();
  const oauthAliases = new Map<string, RuntimePlugin>();
  for (const plugin of plugins) {
    const toolName = plugin.definition.name;
    if (staticToolNames.has(toolName)) {
      collisions.push({ plugin, reason: "static", existingTool: toolName });
      log.warn(LOG_PREFIX, "skipping runtime plugin — name collides with static tool", {
        plugin: plugin.name,
        tool: toolName,
      });
      continue;
    }
    if (seen.has(toolName)) {
      collisions.push({ plugin, reason: "runtime", existingTool: toolName });
      const existing = seen.get(toolName);
      log.warn(LOG_PREFIX, "skipping runtime plugin — name collides with already-loaded runtime plugin", {
        plugin: plugin.name,
        tool: toolName,
        existingPlugin: existing?.name,
      });
      continue;
    }
    seen.set(toolName, plugin);
    registered.push(plugin);
    if (plugin.oauthCallbackAlias !== null) {
      const existingAliasOwner = oauthAliases.get(plugin.oauthCallbackAlias);
      if (existingAliasOwner) {
        oauthAliasCollisions.push({ plugin, alias: plugin.oauthCallbackAlias, existingPlugin: existingAliasOwner.name });
        log.warn(LOG_PREFIX, "skipping OAuth callback alias — already claimed by another runtime plugin", {
          plugin: plugin.name,
          alias: plugin.oauthCallbackAlias,
          existingPlugin: existingAliasOwner.name,
        });
        continue;
      }
      oauthAliases.set(plugin.oauthCallbackAlias, plugin);
    }
  }
  retire(registry, registered);
  registry = registered;
  toolNameIndex = seen;
  oauthAliasIndex = oauthAliases;
  return { registered, collisions, oauthAliasCollisions };
}

function retire(previous: readonly RuntimePlugin[], next: readonly RuntimePlugin[]): void {
  const kept = new Set(next.map((plugin) => plugin.name));
  previous.filter((plugin) => !kept.has(plugin.name)).forEach((plugin) => retiredByName.set(plugin.name, plugin));
  next.forEach((plugin) => retiredByName.delete(plugin.name));
}

export function getRuntimePlugins(): readonly RuntimePlugin[] {
  return registry;
}

/** The plugin to dispatch `packageName` to: the registered one, else one a reload dropped while a
 *  turn that still lists it may be running. */
export function getDispatchableRuntimePlugin(packageName: string): RuntimePlugin | null {
  return registry.find((entry) => entry.name === packageName) ?? retiredByName.get(packageName) ?? null;
}

export function getRuntimePluginByToolName(toolName: string): RuntimePlugin | null {
  return toolNameIndex.get(toolName) ?? null;
}

export function getRuntimePluginByOauthAlias(alias: string): RuntimePlugin | null {
  return oauthAliasIndex.get(alias) ?? null;
}

export function getRuntimeToolDefinitions(): readonly ToolDefinition[] {
  return registry.map((entry) => entry.definition);
}

/** Test-only reset. */
export function _resetRuntimeRegistryForTest(): void {
  registry = [];
  toolNameIndex = new Map();
  oauthAliasIndex = new Map();
  retiredByName.clear();
}
