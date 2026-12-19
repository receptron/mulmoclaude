import { mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { isErrorWithCode } from "@mulmoclaude/common";
import { withKeyedLock } from "../utils/keyedLock.js";

const replacing = new Map<string, Promise<unknown>>();

/** Fills a folder beside `dir` and swaps it in once it is complete; on any failure the previous `dir` stays. Calls for one
 *  `dir` run one after another, in this process, so the fixed names beside it have one owner. */
export function replaceDir<T>(dir: string, fill: (staging: string) => Promise<T>): Promise<T> {
  return withKeyedLock(replacing, dir, () => fillAndSwap(dir, fill));
}

const removeTree = (target: string): Promise<void> => rm(target, { recursive: true, force: true });

async function fillAndSwap<T>(dir: string, fill: (staging: string) => Promise<T>): Promise<T> {
  const beside = (prefix: string): string => path.join(path.dirname(dir), `.${prefix}-${path.basename(dir)}`);
  const staging = beside("replacing");
  await removeTree(staging);
  await mkdir(staging, { recursive: true });
  try {
    const filled = await fill(staging);
    await swapIn(staging, dir, beside("previous"));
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
  await removeTree(backup);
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
