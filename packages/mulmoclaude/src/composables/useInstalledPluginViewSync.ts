// Keep the page's runtime-plugin Views in line with the installed plugins (#3703): the server publishes
// on `installed-plugins:changed` after it reads the ledger again, and a change made while the socket
// was down sends nothing, so a reconnect syncs too. Wired once at app boot via main.ts.

import { PUBSUB_CHANNELS } from "../config/pubsubChannels";
import { syncRuntimePlugins } from "../tools/runtimeLoader";
import { usePubSub } from "./usePubSub";

export function startInstalledPluginViewSync(): void {
  const { subscribe, onReconnect } = usePubSub();
  const sync = (): void => {
    syncRuntimePlugins().catch((err: unknown) => console.warn("[runtime-plugin] view sync failed", err));
  };
  subscribe(PUBSUB_CHANNELS.installedPluginsChanged, sync);
  onReconnect(sync);
}
