// What Settings → Installed plugins lists (#3703): every ledger entry, with the tool it offers when
// that entry is what the server loaded. Matched by name AND version, so a plugin updated since the
// server started reads as not loaded until the next start (or when it failed to load).
import type { InstallPlan, LedgerEntry } from "@mulmoclaude/core/runtime-plugins";
import type { InstalledPluginRow, InstallPlanView } from "../../src/config/installedPlugins.js";

export interface LoadedPluginRef {
  name: string;
  version: string;
  toolName: string;
}

const loadedKey = (name: string, version: string): string => JSON.stringify([name, version]);

export function installedPluginRows(entries: readonly LedgerEntry[], loaded: readonly LoadedPluginRef[]): InstalledPluginRow[] {
  const toolByKey = new Map(loaded.map((plugin) => [loadedKey(plugin.name, plugin.version), plugin.toolName]));
  return entries.map((entry) => ({
    name: entry.name,
    version: entry.version,
    source: entry.source ?? null,
    installedAt: entry.installedAt,
    toolName: toolByKey.get(loadedKey(entry.name, entry.version)) ?? null,
  }));
}

/** The plan as the page shows it: the replaced entry cut down to what the page says about it. */
export const planView = (plan: InstallPlan): InstallPlanView => ({
  name: plan.name,
  version: plan.version,
  source: plan.source,
  tgz: plan.tgz,
  replaces: plan.replaces
    ? { version: plan.replaces.version, source: plan.replaces.source ?? null, tgz: plan.replaces.tgz, installedAt: plan.replaces.installedAt }
    : null,
});
