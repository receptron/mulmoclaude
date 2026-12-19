import { chmod, cp, lstat, mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { workspaceEntry, workspaceEntryPath, workspaceFolderPath } from "./workspaceBoundary.js";
import { copyFileAtPath } from "./workspaceWrite.js";

async function copyInto(src: string, dest: string): Promise<void> {
  const info = await lstat(src);
  if (info.isFile()) await copyFileAtPath(src, dest);
  else if (info.isDirectory()) await copyFolderInto(src, dest, info.mode);
  else await cp(src, workspaceEntryPath(dest)); // a link is copied as a link
}

async function copyFolderInto(src: string, dest: string, mode: number): Promise<void> {
  await mkdir(workspaceFolderPath(dest), { recursive: true });
  for (const name of await readdir(src)) await copyInto(path.join(src, name), path.join(dest, name));
  await chmod(workspaceFolderPath(dest), mode); // last: a read-only folder could not be filled
}

/** `cp(src, dest, { recursive: true })` where `dest` may lie inside the workspace: there every file and folder is checked as
 *  it is written, since a large copy takes long. Reads each file whole, so not for a database. */
export async function copyTreeAtPath(src: string, dest: string): Promise<void> {
  if (workspaceEntry(dest) === null) await cp(src, dest, { recursive: true });
  else await copyInto(src, dest);
}
