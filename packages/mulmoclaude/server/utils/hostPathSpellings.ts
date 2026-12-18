// How a host path is really reached. A bind mount follows links, so a check on
// the spelling alone can be walked past by a link anywhere along the path.

import { readlinkSync } from "node:fs";
import path from "node:path";
import { realpathSyncOrNull } from "@mulmoclaude/core/files";

const MAX_LINK_HOPS = 40;
const SEPARATORS = path.sep === "\\" ? /[\\/]/ : /\//;

/** Links left to follow in one lookup. Shared by every branch of it, so links that lead to each other end. */
interface LinkBudget {
  left: number;
}

function spendOnTarget(entry: string, budget: LinkBudget): string | null {
  try {
    const target = readlinkSync(entry);
    budget.left -= 1;
    return target;
  } catch {
    return null;
  }
}

const step = (current: string, segment: string): string => (segment === ".." ? path.dirname(current) : path.join(current, segment));

// The filesystem follows each folder before it applies a `..`, so collapsing the
// text first (`path.resolve`) can name another place.
function destinationWithin(entry: string, target: string, budget: LinkBudget): string {
  const { root } = path.parse(target);
  const segments = target
    .slice(root.length)
    .split(SEPARATORS)
    .filter((segment) => segment !== "" && segment !== ".");
  const start = path.resolve(realPathWithin(path.dirname(entry), budget), root);
  const folder = segments.slice(0, -1).reduce((current, segment) => realPathWithin(step(current, segment), budget), start);
  return segments.slice(-1).reduce(step, folder);
}

function realPathWithin(absPath: string, budget: LinkBudget): string {
  if (budget.left <= 0) return absPath; // links in a circle: nothing can be opened through them
  const real = realpathSyncOrNull(absPath);
  const parent = path.dirname(absPath);
  if (real !== null || parent === absPath) return real ?? absPath;
  const target = spendOnTarget(absPath, budget);
  if (target !== null) return realPathWithin(destinationWithin(absPath, target, budget), budget);
  return path.join(realPathWithin(parent, budget), path.basename(absPath));
}

/** The place the link `entry` names with the text `target`. The last name in it is not followed further. */
export function linkDestination(entry: string, target: string): string {
  return destinationWithin(entry, target, { left: MAX_LINK_HOPS });
}

/** The nearest existing ancestor resolved, the missing rest kept: a missing leaf
 *  under a linked directory, or a link to something missing, still resolves to
 *  where it would be created. */
export function nearestRealPath(absPath: string): string {
  return realPathWithin(absPath, { left: MAX_LINK_HOPS });
}

/** `hostPath` as given and as it really is. */
export function hostPathSpellings(hostPath: string): string[] {
  return [...new Set([hostPath, nearestRealPath(path.resolve(hostPath))])];
}

/** Every spelling of a login file: as configured, at its place in the resolved
 *  directory, and where a link at the file itself points, existing or not. */
export function loginFileSpellings(loginFile: string): string[] {
  const resolved = path.resolve(loginFile);
  const inRealDir = path.join(nearestRealPath(path.dirname(resolved)), path.basename(resolved));
  return [...new Set([...hostPathSpellings(loginFile), inRealDir])];
}
