import { statSync } from "node:fs";

/** The identity of the folder `dir` leads to; null when it leads to no folder. */
export const reachedFolderId = (dir: string): string | null => {
  const found = statSync(dir, { bigint: true, throwIfNoEntry: false });
  return found === undefined || !found.isDirectory() ? null : `${found.dev}:${found.ino}`;
};

/** Throws unless `dir` still leads to the folder `identity` was taken of. A folder moved while it was filled is replaced by one that
 *  the later writes made, which holds only part of what was written. */
export function assertSameFolder(dir: string, identity: string | null): void {
  if (identity === null || reachedFolderId(dir) !== identity) throw new Error(`${dir} was moved or replaced while it was being filled; it was not used`);
}
