import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { isErrorWithCode } from "@mulmoclaude/common";
import { assertSameFolder, reachedFolderId, workspaceEntryPath, workspaceFolderPath } from "@mulmoclaude/core/files";

const isDirectory = async (dir: string): Promise<boolean> => (await stat(dir).catch(() => null))?.isDirectory() === true;

// Dot-prefixed, so skill discovery never lists a folder still being filled; not named after the skill, so a name near the
// length limit still fits.
const stagingBeside = (dir: string): string => path.join(path.dirname(dir), `.new-${randomUUID()}`);

/** Moves the filled folder in; false when the name was taken meanwhile. A rename onto a non-empty folder fails, so a skill
 *  saved there in the meantime is kept. */
async function publish(staging: string, dir: string): Promise<boolean> {
  if (await isDirectory(dir)) return false;
  try {
    await rename(staging, workspaceEntryPath(dir));
    return true;
  } catch (err) {
    // These also mean other things (EPERM: a real permission refusal on POSIX), so only a folder now there makes it "taken".
    if (isErrorWithCode(err) && ["ENOTEMPTY", "EEXIST", "EPERM"].includes(err.code) && (await isDirectory(dir))) return false;
    throw err;
  }
}

const skillsParentOf = (skillDir: string): string => workspaceFolderPath(path.dirname(skillDir));

/** The skill is published where its skills folder led when the fill began; if the folder leads elsewhere now, discovery would
 *  not see it there, so the save fails rather than report a skill that is not active. */
function assertSkillsParentUnmoved(skillDir: string, parent: string): void {
  if (skillsParentOf(skillDir) !== parent) throw new Error(`${path.dirname(skillDir)} leads elsewhere than when the skill was being saved; nothing was saved`);
}

/** Creates a skill folder filled by `fill`; false when the name is already taken, which a concurrent request can cause. The
 *  folder is filled beside its name and moved in whole, so a failed fill leaves nothing behind and removes nothing else. */
export async function createSkillDir(skillDir: string, fill: (dir: string) => Promise<void>): Promise<boolean> {
  // Asked again once it exists: a folder not there yet is named as spelled, which a link on the way can make differ.
  await mkdir(skillsParentOf(skillDir), { recursive: true });
  const parent = skillsParentOf(skillDir);
  const dir = path.join(parent, path.basename(skillDir));
  if (await isDirectory(dir)) return false;
  const staging = stagingBeside(dir);
  await mkdir(workspaceEntryPath(staging));
  const filling = reachedFolderId(workspaceEntryPath(staging));
  try {
    await fill(staging);
    assertSkillsParentUnmoved(skillDir, parent);
    assertSameFolder(workspaceEntryPath(staging), filling);
    return await publish(staging, dir);
  } finally {
    // Only the folder this call made: one that replaced it holds part of what was written, or is someone's.
    if (reachedFolderId(workspaceEntryPath(staging)) === filling)
      await rm(workspaceEntryPath(staging), { recursive: true, force: true }).catch(() => undefined);
  }
}
