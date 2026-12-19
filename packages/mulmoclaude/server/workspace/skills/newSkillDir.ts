import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { workspaceFolderPath } from "@mulmoclaude/core/files";

/** Creates a skill folder that must not exist yet and fills it. When filling fails the folder is removed: a folder left
 *  behind would read as an active skill and block the next attempt. */
export async function createSkillDir(skillDir: string, fill: (dir: string) => Promise<void>): Promise<void> {
  const parent = workspaceFolderPath(path.dirname(skillDir));
  const dir = path.join(parent, path.basename(skillDir));
  await mkdir(parent, { recursive: true });
  await mkdir(dir);
  try {
    await fill(dir);
  } catch (err) {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    throw err;
  }
}
