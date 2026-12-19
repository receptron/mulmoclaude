import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { workspaceEntryPath, workspaceFolderPath } from "@mulmoclaude/core/files";

const isDirectory = async (dir: string): Promise<boolean> => (await stat(dir).catch(() => null))?.isDirectory() === true;

const removeNew = async (dir: string): Promise<void> => rm(workspaceEntryPath(dir), { recursive: true, force: true });

async function makeNew(dir: string): Promise<boolean> {
  try {
    await mkdir(dir);
    return true;
  } catch (err) {
    if (await isDirectory(dir)) return false;
    throw err;
  }
}

/** Creates a skill folder and fills it; false when it is already there, which a concurrent request can cause. When filling
 *  fails the folder is removed: one left behind would read as an active skill and block the next attempt. */
export async function createSkillDir(skillDir: string, fill: (dir: string) => Promise<void>): Promise<boolean> {
  const parent = workspaceFolderPath(path.dirname(skillDir));
  const dir = path.join(parent, path.basename(skillDir));
  await mkdir(parent, { recursive: true });
  if (!(await makeNew(dir))) return false;
  try {
    await fill(dir);
  } catch (err) {
    await removeNew(dir).catch(() => undefined);
    throw err;
  }
  return true;
}
