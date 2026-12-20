import { chmod, cp, lstat, mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { liesWithin, workspaceEntryPath, workspaceFolderPath } from "./workspaceBoundary.js";
import { copyFileAtPath } from "./workspaceWrite.js";
import { assertSameFolder, reachedFolderId } from "./folderIdentity.js";

async function copyInto(src: string, dest: string): Promise<void> {
  const info = await lstat(src);
  if (info.isFile()) await copyFileAtPath(src, dest);
  else if (info.isDirectory()) await copyFolderInto(src, dest, info.mode);
  else await cp(src, workspaceEntryPath(dest)); // a link is copied as a link
}

const OWNER_ALL = 0o700;

async function copyFolderInto(src: string, dest: string, mode: number): Promise<void> {
  await mkdir(workspaceFolderPath(dest), { recursive: true });
  const filling = reachedFolderId(workspaceFolderPath(dest));
  for (const name of await readdir(src)) await copyInto(path.join(src, name), path.join(dest, name));
  assertSameFolder(workspaceFolderPath(dest), filling);
  // Last, as a read-only folder could not be filled; the owner keeps write, or the copy could never be replaced or removed.
  await chmod(workspaceFolderPath(dest), mode | OWNER_ALL);
}

/** `cp(src, dest, { recursive: true })`, except that folders stay writable by their owner. Where `dest` lies inside the
 *  workspace, every file and folder is checked as it is written, since a large copy takes long. Where either end is covered, each
 *  file is copied a piece at a time, otherwise by `copyFile`; a database being written meanwhile is not copied as one
 *  consistent state. */
export async function copyTreeAtPath(src: string, dest: string): Promise<void> {
  // As `cp` refuses: the copy would land in what it is still reading and never end.
  if ((await lstat(src)).isDirectory() && liesWithin(src, dest)) throw new Error(`cannot copy ${src} to a folder inside itself (${dest})`);
  await copyInto(src, dest);
}
