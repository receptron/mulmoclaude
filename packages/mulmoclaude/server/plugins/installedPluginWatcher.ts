// Reads the installed-plugin ledger again when `plugins/` changes, while the server runs (#3703): an
// install from `mulmoclaude plugin`, from Settings, from MulmoTerminal on the same workspace, or a hand
// edit of `plugins.json` is offered from the next turn without a restart. The decisions are in
// ledgerReloadScheduler.ts.
import { mkdirSync, watch } from "node:fs";
import { log } from "../system/logger/index.js";
import { createReloadScheduler } from "./ledgerReloadScheduler.js";

const LOG_PREFIX = "plugins/runtime";
// Long enough to gather an install's file writes and rename, short enough to feel immediate.
const QUIET_MS = 300;

export interface InstalledPluginWatcherDeps {
  pluginsDir: string;
  /** Loads the ledger again and re-registers; answers the installed plugin names before and after. */
  reload: () => Promise<{ before: string[]; after: string[] }>;
  /** Tells open pages; called after every reload, since new bytes of one version keep its name. */
  notify: (after: string[]) => void;
}

/** Starts watching; returns the function that stops it. Watching never stops the server. */
export function watchInstalledPlugins(deps: InstalledPluginWatcherDeps): () => void {
  const scheduler = createReloadScheduler({
    reload: async () => {
      const { before, after } = await deps.reload();
      log.info(LOG_PREFIX, "reloaded the installed plugins", { before, after });
      deps.notify(after);
    },
    setTimer: (run, delayMs) => setTimeout(run, delayMs),
    clearTimer: (timer) => clearTimeout(timer),
    quietMs: QUIET_MS,
    onError: (err) => log.warn(LOG_PREFIX, "reloading the installed plugins failed; the ones offered before stay offered", { error: String(err) }),
  });
  try {
    // The folder an install writes into; made here so it can be watched before the first install.
    mkdirSync(deps.pluginsDir, { recursive: true });
    const watcher = watch(deps.pluginsDir, (_event, fileName) => scheduler.notice(fileName === null ? null : String(fileName)));
    // Read once now: a change between the first load at start and this watch produced no event.
    scheduler.notice(null);
    watcher.on("error", (err) => log.warn(LOG_PREFIX, `stopped watching ${deps.pluginsDir}`, { error: String(err) }));
    return () => watcher.close();
  } catch (err) {
    log.warn(LOG_PREFIX, `cannot watch ${deps.pluginsDir}; installed plugins load at start only`, { error: String(err) });
    return () => undefined;
  }
}
