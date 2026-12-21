import { readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { isWithinRoot, leadsOutsideWorkspace, workspaceFolderPath } from "@mulmoclaude/core/files";
import type { StoryPlaces } from "@mulmoclaude/mulmoscript-plugin/server";

const FOLDER_REFUSED = "the script's output folder leads outside the workspace or holds a link; nothing was generated";

function realpathOrNull(target: string): string | null {
  try {
    return realpathSync(target);
  } catch {
    return null;
  }
}

function closestExistingReal(target: string): string | null {
  const real = realpathOrNull(target);
  if (real !== null) return real;
  const parent = path.dirname(target);
  return parent === target ? null : closestExistingReal(parent);
}

/** A file that does not exist is not read, so it is not outside. */
function readsOutside(workspaceReal: string, target: string): boolean {
  const real = realpathOrNull(target);
  return real !== null && !isWithinRoot(workspaceReal, real);
}

function holdsLink(folder: string): boolean {
  if (realpathOrNull(folder) === null) return false;
  return readdirSync(folder, { recursive: true, withFileTypes: true }).some((entry) => entry.isSymbolicLink());
}

// mulmocast writes with plain `fs`, which follows a link wherever it leads, so a link anywhere below is refused.
function folderRefused(workspaceReal: string, folder: string): boolean {
  const existing = closestExistingReal(folder);
  if (existing === null || !isWithinRoot(workspaceReal, existing)) return true;
  return leadsOutsideWorkspace(() => workspaceFolderPath(folder)) || holdsLink(folder);
}

/** Why mulmocast may not read or write these places, or null. */
export function storyRefusal(workspaceRoot: string, places: StoryPlaces): string | null {
  const workspaceReal = realpathOrNull(workspaceRoot);
  if (workspaceReal === null || places.folders.some((folder) => folderRefused(workspaceReal, folder))) return FOLDER_REFUSED;
  const outside = places.references.find((reference) => readsOutside(workspaceReal, reference));
  return outside === undefined ? null : `the script refers to a file outside the workspace (${outside}); nothing was generated`;
}

/** True when the stories folder really lies outside the workspace and `target` was found in it. */
export function foundInStoriesOutside(workspaceRoot: string, storiesDir: string, target: string): boolean {
  const workspaceReal = realpathOrNull(workspaceRoot);
  const storiesReal = realpathOrNull(storiesDir);
  if (workspaceReal === null || storiesReal === null || isWithinRoot(workspaceReal, storiesReal)) return false;
  return isWithinRoot(storiesReal, target);
}
