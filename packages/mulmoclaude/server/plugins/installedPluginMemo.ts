// What the user-installed plugin load remembers between reads of the ledger (#3703). A plugin loaded
// once stays loaded for the same unpacked folder (its name carries the package file's hash), so a
// reload does not run an unchanged plugin's setup a second time — setup registers tasks and
// subscriptions that have no way to be undone. And which loaded plugins came from the ledger — by
// unpacked folder, not by name, so a preset that shares a package name is not mistaken for one —
// which every role is offered.
import type { RuntimePlugin } from "@mulmoclaude/core/runtime-plugins";

export interface InstalledPluginMemo {
  /** The plugin already loaded from `cachePath`, or the result of `load` (remembered when not null). */
  load: (cachePath: string, load: () => Promise<RuntimePlugin | null>) => Promise<RuntimePlugin | null>;
  /** Forgets every folder not in `cachePaths`: removed or replaced plugins. */
  retainOnly: (cachePaths: ReadonlySet<string>) => void;
  /** Records the plugins the ledger supplied at this load. */
  setInstalled: (plugins: readonly Pick<RuntimePlugin, "cachePath">[]) => void;
  isInstalled: (plugin: Pick<RuntimePlugin, "cachePath">) => boolean;
}

export function createInstalledPluginMemo(): InstalledPluginMemo {
  const byCachePath = new Map<string, RuntimePlugin>();
  const installed = new Set<string>();
  return {
    load: async (cachePath, load) => {
      const known = byCachePath.get(cachePath);
      if (known) return known;
      const plugin = await load();
      if (plugin) byCachePath.set(cachePath, plugin);
      return plugin;
    },
    retainOnly: (cachePaths) => {
      [...byCachePath.keys()].filter((cachePath) => !cachePaths.has(cachePath)).forEach((cachePath) => byCachePath.delete(cachePath));
    },
    setInstalled: (plugins) => {
      installed.clear();
      plugins.forEach((plugin) => installed.add(plugin.cachePath));
    },
    isInstalled: (plugin) => installed.has(plugin.cachePath),
  };
}

/** This process's memo, shared by the loader and the role gate. */
export const installedPluginMemo = createInstalledPluginMemo();
