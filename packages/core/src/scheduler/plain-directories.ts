import { lstat } from "node:fs/promises";

// A link anywhere in a chain of directories would send what is written under it — and any
// unlink — outside the tree. Checked, not prevented: a link swapped in between this check and
// the use is out of scope, as the workspace is the user's own.
export async function assertPlainDirectories(dirs: readonly string[]): Promise<void> {
  const stats = await Promise.all(dirs.map((dir) => lstat(dir)));
  const linked = dirs.find((_dir, index) => !stats[index]?.isDirectory());
  if (linked !== undefined) throw new Error(`skill claim directory is not a plain directory: ${linked}`);
}
