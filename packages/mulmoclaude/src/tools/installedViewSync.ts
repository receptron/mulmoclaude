// Which runtime-plugin Views the page has to (re)load or drop, given what it loaded and what the server
// lists now. Same rule as MulmoTerminal's. Pure, so it is tested without a browser.

export interface ListedRuntimePlugin {
  name: string;
  version: string;
  toolName: string;
  description: string;
  /** Absolute URL prefix; the dist files live under it. */
  assetBase: string;
  /** The exact contents; absent for a dev plugin. */
  contentKey?: string;
}

/** What a View was loaded from: the same name and version with different bytes is a different View. */
export const viewKey = (plugin: ListedRuntimePlugin): string => `${plugin.name}@${plugin.version}#${plugin.contentKey ?? ""}`;

/** Where a View's files are fetched from. The content key is a PATH segment, because the browser keeps
 *  an imported module for the life of the page, keyed by its URL, and a reinstall can keep the name and
 *  version; in the path, the View's relative imports of its own chunks carry it too. */
export const viewAssetBase = (plugin: ListedRuntimePlugin): string =>
  plugin.contentKey === undefined ? plugin.assetBase : `${plugin.assetBase}/@${encodeURIComponent(plugin.contentKey)}`;

export interface ViewSyncPlan {
  load: ListedRuntimePlugin[];
  drop: string[];
}

/** `loaded` maps a tool name to the key its View was loaded from. */
export function planViewSync(loaded: ReadonlyMap<string, string>, listed: readonly ListedRuntimePlugin[]): ViewSyncPlan {
  const listedTools = new Set(listed.map((plugin) => plugin.toolName));
  return {
    load: listed.filter((plugin) => loaded.get(plugin.toolName) !== viewKey(plugin)),
    drop: [...loaded.keys()].filter((toolName) => !listedTools.has(toolName)),
  };
}
