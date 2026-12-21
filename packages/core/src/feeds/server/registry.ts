// List the registered data-source feeds. Feeds are CREATED / REMOVED by
// the agent writing / deleting `feeds/<slug>/schema.json` directly (see
// config/helps/feeds.md) — the host only discovers + retrieves them.
// icon / dataPath defaults for agent-authored feed schemas are applied in
// `collection/server/discovery.ts` (source === "feed").

import { rm } from "node:fs/promises";
import path from "node:path";
import { assertRemovableInOrder, isWorkspaceEscapeError, workspaceEntry, workspaceEntryPath, workspaceFolderPath } from "../../files/workspaceBoundary.js";
import { discoverCollections, resolveDataDir, safeSlugName, type LoadedCollection } from "../../collection/server/index.js";
import { log, requireFeedsHost } from "./host.js";
import { feedDir } from "../paths.js";

/** Every registered feed, as a discovered collection (carrying its
 *  validated schema, `ingest`, and resolved `dataDir`). */
export async function listFeeds(workspaceRoot: string = requireFeedsHost().workspaceRoot): Promise<LoadedCollection[]> {
  const all = await discoverCollections({ workspaceRoot });
  return all.filter((collection) => collection.source === "feed");
}

/** The records folder to remove, or nothing when it leads elsewhere and no boundary is enforced. Under one it is always
 *  listed, so a folder linked out refuses the whole delete instead of leaving the records behind. */
function recordsTarget(workspaceRoot: string, safeSlug: string): string[] {
  const named = path.join(workspaceRoot, "data", "feeds", safeSlug);
  // Removing the entry would only unlink a records folder that is itself a link out, even one leading nowhere; so it is asked as a folder.
  workspaceFolderPath(named);
  const resolved = resolveDataDir(`data/feeds/${safeSlug}`, workspaceRoot);
  if (resolved !== null) return [resolved];
  return workspaceEntry(named) === null ? [] : [named];
}

/** Delete a feed entirely: its records AND its `feeds/<slug>/` directory
 *  (schema + state). Idempotent. Host-side only (backs the UI delete
 *  button); the agent removes a feed by deleting both directories itself.
 *
 *  The records dir is derived from the SLUG (`data/feeds/<slug>`), never
 *  from the schema's `dataPath` — feeds are forced into that namespace at
 *  discovery, so a malformed/hostile `dataPath` can't redirect this delete
 *  at another app's data (e.g. `data/wiki`). `resolveDataDir` also rejects
 *  any path that escapes the workspace. */
export async function removeFeed(workspaceRoot: string, slug: string): Promise<boolean> {
  const safe = safeSlugName(slug);
  if (safe === null) return false;
  // Both resolved before either is removed: a refusal throws with the feed and its records intact.
  const targets = [...recordsTarget(workspaceRoot, safe), feedDir(safe, workspaceRoot)];
  targets.forEach((target) => workspaceEntryPath(target));
  assertRemovableInOrder(targets);
  try {
    for (const target of targets) await rm(workspaceEntryPath(target), { recursive: true, force: true }); // asked again: the one before can take long
    log.info("feeds", "feed + records removed", { slug: safe });
    return true;
  } catch (error) {
    if (isWorkspaceEscapeError(error)) throw error;
    log.warn("feeds", "feed remove failed", { slug: safe, error: String(error) });
    return false;
  }
}
