// Whether what an extracted package holds stays inside it once links are followed. `tar` refuses to
// WRITE outside the folder (absolute and `..` members, writes through a link), but it keeps a symlink
// member as a link, so a file inside can point anywhere; these checks follow it.
import { readdirSync } from "node:fs";
import path from "node:path";
import { isInsideRoot, realpathSyncOrNull } from "../files/containment.js";

/** True when `file` exists and, with every link followed, is inside `root`. */
export function resolvesInside(file: string, root: string): boolean {
  const rootReal = realpathSyncOrNull(root);
  const fileReal = realpathSyncOrNull(file);
  return rootReal !== null && fileReal !== null && isInsideRoot(rootReal, fileReal);
}

/** The first symlink under `root` that leads outside it (or nowhere), relative to `root`; null when
 *  every link stays inside. */
export function linkLeadingOut(root: string, dir: string = root): string | null {
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isSymbolicLink() && !resolvesInside(full, root)) return path.relative(root, full);
    const nested = item.isDirectory() ? linkLeadingOut(root, full) : null;
    if (nested !== null) return nested;
  }
  return null;
}
