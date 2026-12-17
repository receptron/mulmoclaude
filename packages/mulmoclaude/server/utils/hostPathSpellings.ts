// How a host path is really reached. A bind mount follows links, so a check on
// the spelling alone can be walked past by a link anywhere along the path.

import path from "node:path";
import { realpathSyncOrNull } from "@mulmoclaude/core/files";

// The nearest existing ancestor resolved, the missing rest kept: a missing leaf
// under a linked directory still resolves to where it would be created.
function nearestRealPath(absPath: string): string {
  const real = realpathSyncOrNull(absPath);
  if (real !== null) return real;
  const parent = path.dirname(absPath);
  return parent === absPath ? absPath : path.join(nearestRealPath(parent), path.basename(absPath));
}

/** `hostPath` as given and as it really is. */
export function hostPathSpellings(hostPath: string): string[] {
  return [...new Set([hostPath, nearestRealPath(path.resolve(hostPath))])];
}

/** Every spelling of a login file: as configured, at its place in the resolved
 *  directory, and where a link at the file itself points. */
export function loginFileSpellings(loginFile: string): string[] {
  const resolved = path.resolve(loginFile);
  const inRealDir = path.join(nearestRealPath(path.dirname(resolved)), path.basename(resolved));
  return [...new Set([...hostPathSpellings(loginFile), inRealDir])];
}
