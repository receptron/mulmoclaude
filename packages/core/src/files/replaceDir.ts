import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { isErrorWithCode } from "@mulmoclaude/common";

const removeTree = (target: string): Promise<void> => rm(target, { recursive: true, force: true });

/** Fills a folder beside `dir` and swaps it in once it is complete. A rejection means the previous `dir` is still there; once
 *  swapped in it has succeeded, and a previous folder that cannot be removed goes to `onLeftover` and is retried next time.
 *  The names beside `dir` are fixed, so the caller must not run two at once on one folder, whatever case its name is in. */
export async function replaceDir<T>(dir: string, fill: (staging: string) => Promise<T>, onLeftover: (err: unknown) => void): Promise<T> {
  const beside = (prefix: string): string => path.join(path.dirname(dir), `.${prefix}-${path.basename(dir)}`);
  const staging = beside("replacing");
  await removeTree(staging);
  await mkdir(staging, { recursive: true });
  const backup = beside("previous");
  try {
    const filled = await fill(staging);
    await swapIn(staging, dir, backup);
    await removeTree(backup).catch(onLeftover);
    return filled;
  } catch (err) {
    await removeTree(staging).catch(() => undefined);
    throw err;
  }
}

async function swapIn(staging: string, dir: string, backup: string): Promise<void> {
  await removeTree(backup);
  const hadPrevious = await renameIfPresent(dir, backup);
  try {
    await rename(staging, dir);
  } catch (err) {
    if (hadPrevious) await rename(backup, dir);
    throw err;
  }
}

async function renameIfPresent(from: string, dest: string): Promise<boolean> {
  try {
    await rename(from, dest);
    return true;
  } catch (err) {
    if (isErrorWithCode(err) && err.code === "ENOENT") return false;
    throw err;
  }
}
