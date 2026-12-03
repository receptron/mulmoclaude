// Keep the page's runtime-plugin Views in line with the installed plugins (#3703): the server publishes
// on `installed-plugins:changed` after it reads the ledger again, and a change made while the socket
// was down — or before it first connected — sends nothing, so every connect syncs too. Wired once at
// app boot via main.ts.

import { PUBSUB_CHANNELS } from "../config/pubsubChannels";
import { syncRuntimePlugins } from "../tools/runtimeLoader";
import { usePubSub } from "./usePubSub";

export interface PluginChangeSource {
  subscribe: (channel: string, callback: () => void) => unknown;
  /** Fires on every connect, the first included. */
  onConnect: (handler: () => void) => unknown;
}

/** Runs `sync` when the installed plugins change and on every connect. */
export function followInstalledPlugins(source: PluginChangeSource, sync: () => void): void {
  source.subscribe(PUBSUB_CHANNELS.installedPluginsChanged, () => sync());
  source.onConnect(sync);
}

export function startInstalledPluginViewSync(): void {
  followInstalledPlugins(usePubSub(), () => {
    syncRuntimePlugins().catch((err: unknown) => console.warn("[runtime-plugin] view sync failed", err));
  });
}
