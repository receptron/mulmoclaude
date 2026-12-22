/**
 * The directory of a markdown document, as the `basePath` its relative image
 * refs resolve against. Backslashes count as separators, because a path may
 * arrive in Windows spelling and splitting on "/" alone would call
 * `docs\\notes.md` a bare file name. A bare file name gives "" (the workspace
 * root); a file directly under the filesystem root gives "/", so `./a.png`
 * stays `/a.png` instead of becoming the workspace's `a.png`.
 */
export function documentDirOf(filePath: string): string {
  const normalized = filePath.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  if (idx < 0) return "";
  return idx === 0 ? "/" : normalized.slice(0, idx);
}
