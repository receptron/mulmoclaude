import { dirname, join } from "node:path";

/** The nearest directory at or above `start` holding a package.json, or null when none up to the filesystem root does. */
export function nearestPackageRoot(start: string, hasFile: (target: string) => boolean): string | null {
  if (hasFile(join(start, "package.json"))) return start;
  const parent = dirname(start);
  return parent === start ? null : nearestPackageRoot(parent, hasFile);
}
