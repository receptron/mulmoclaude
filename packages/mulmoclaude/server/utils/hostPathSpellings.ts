// How a host path is really reached. A bind mount follows links, so a check on
// the spelling alone can be walked past by a link anywhere along the path.

import { readlinkSync } from "node:fs";
import path from "node:path";
import { realpathSyncOrNull } from "@mulmoclaude/core/files";

const MAX_LINK_HOPS = 40;

function linkTargetOrNull(entry: string): string | null {
  try {
    return readlinkSync(entry);
  } catch {
    return null;
  }
}

/** The nearest existing ancestor resolved, the missing rest kept: a missing leaf
 *  under a linked directory, or a link to something missing, still resolves to
 *  where it would be created. */
export function nearestRealPath(absPath: string, hopsLeft: number = MAX_LINK_HOPS): string {
  const real = realpathSyncOrNull(absPath);
  const parent = path.dirname(absPath);
  if (real !== null || parent === absPath) return real ?? absPath;
  const realParent = nearestRealPath(parent, hopsLeft);
  const target = hopsLeft === 0 ? null : linkTargetOrNull(absPath);
  return target === null ? path.join(realParent, path.basename(absPath)) : nearestRealPath(path.resolve(realParent, target), hopsLeft - 1);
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
