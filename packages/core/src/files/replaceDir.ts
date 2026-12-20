import { chmod, lstat, mkdir, readdir, rename, rm } from "node:fs/promises";
import { lstatSync } from "node:fs";
import path from "node:path";
import { isErrorWithCode } from "@mulmoclaude/common";
import { listFolderOrEmpty } from "./missing.js";
import { liesWithin, workspaceEntryPath } from "./workspaceBoundary.js";
import { assertSameFolder, reachedFolderId } from "./folderIdentity.js";

export interface ReplaceDirOptions {
  /** The folder was chosen because nothing was there: whatever has appeared since is kept, and the call rejects with `EEXIST`.
   *  An empty folder is the exception: it is taken. */
  mustBeNew?: boolean;
  /** The new folder is in place, but the old one could not be removed. It is tried again next time. */
  onLeftover: (err: unknown) => void;
}

const REPLACING = ".mulmoclaude-replacing-";
const PREVIOUS = ".mulmoclaude-previous-";

const OWNER_ALL = 0o700;
// A file-name component, in bytes, on the file systems a workspace lives on.
const NAME_MAX_BYTES = 255;

/** Lets the owner remove what is inside: a folder copied read-only would otherwise stay, and block every later swap. */
async function makeRemovable(target: string): Promise<void> {
  const info = await lstat(target);
  if (!info.isDirectory()) return;
  await chmod(target, info.mode | OWNER_ALL);
  for (const name of await readdir(target)) await makeRemovable(path.join(target, name));
}

/** `rm -rf`, where a read-only folder inside does not stop it. Filling can take long, so where the path leads is asked again. */
export async function removeTree(target: string): Promise<void> {
  try {
    await rm(workspaceEntryPath(target), { recursive: true, force: true });
  } catch (err) {
    if (!isErrorWithCode(err) || (err.code !== "EACCES" && err.code !== "EPERM")) throw err;
    await makeRemovable(workspaceEntryPath(target));
    await rm(workspaceEntryPath(target), { recursive: true, force: true });
  }
}
const move = async (from: string, dest: string): Promise<void> => rename(workspaceEntryPath(from), workspaceEntryPath(dest));
const isPresent = (target: string): boolean => lstatSync(target, { throwIfNoEntry: false }) !== undefined;

const beside = (dir: string, prefix: string): string => path.join(path.dirname(dir), `${prefix}${path.basename(dir)}`);

const fits = (name: string): boolean => Buffer.byteLength(path.basename(name)) <= NAME_MAX_BYTES;

/** What an interrupted swap can leave beside `dir`. Deleting `dir` for good has to delete these too, or it comes back. A name
 *  too long to exist is left out. */
export const setAsideBeside = (dir: string): string[] => [beside(dir, REPLACING), beside(dir, PREVIOUS)].filter(fits);

/** True when `dir` really lies inside a copy beside it, which its replacement clears before anything new is built. */
export const leadsIntoSetAside = (dir: string): boolean => setAsideBeside(dir).some((copy) => liesWithin(copy, dir));

/** Fills a folder beside `dir` and swaps it in once it is complete; a rejection means the new one did not go in.
 *
 *  Of the two names beside `dir`, the `REPLACING` one is always disposable. The `PREVIOUS` one is there only during the swap, and while
 *  `dir` is missing it is the only copy, so a run that finds it so puts it back first.
 *
 *  Both names are fixed: the caller must not run two at once on one folder, whatever case its name is in. */
export async function replaceDir<T>(dir: string, fill: (staging: string) => Promise<T>, { mustBeNew = false, onLeftover }: ReplaceDirOptions): Promise<T> {
  const staging = beside(dir, REPLACING);
  const previous = beside(dir, PREVIOUS);
  if (leadsIntoSetAside(dir)) throw new Error(`${dir} leads into a copy beside it that replacing it would clear; nothing was changed`);
  await removeTree(staging);
  await settleInterruptedSwap(dir, previous);
  await mkdir(workspaceEntryPath(staging), { recursive: true });
  const filling = reachedFolderId(workspaceEntryPath(staging));
  const filled = await fillAndSwap(
    dir,
    staging,
    previous,
    async (into) => {
      const result = await fill(into);
      assertSameFolder(workspaceEntryPath(staging), filling);
      return result;
    },
    mustBeNew,
  ).catch(async (err: unknown) => {
    // Only the folder this call made: one that replaced it is someone's, or holds part of what was written.
    if (reachedFolderId(workspaceEntryPath(staging)) === filling) await removeTree(staging).catch(() => undefined);
    throw err;
  });
  await discard(previous, staging).catch(onLeftover);
  return filled;
}

/** Puts back `dir` when an interrupted swap left it aside, and removes nothing. */
export async function restoreInterruptedSwap(dir: string): Promise<void> {
  const previous = beside(dir, PREVIOUS);
  if (fits(previous) && !isPresent(dir)) await renameIfPresent(previous, dir);
}

/** The folders of `parent` that `restoreInterruptedSwaps` would move: left aside by an interrupted swap, with nothing at their own name. */
export async function setAsidesIn(parent: string): Promise<string[]> {
  const names = (await listFolderOrEmpty(parent)).filter((name) => name.startsWith(PREVIOUS));
  return names.filter((name) => !isPresent(path.join(parent, name.slice(PREVIOUS.length)))).map((name) => path.join(parent, name));
}

/** Puts back every folder of `parent` that an interrupted swap left aside, and removes nothing. For a caller that looks through
 *  `parent` to decide which folder to replace: one left aside is still there, under its own name. One that cannot be put back is reported and
 *  does not stop the others. */
export async function restoreInterruptedSwaps(parent: string, onFailure: (name: string, err: unknown) => void): Promise<void> {
  const aside = (await listFolderOrEmpty(parent)).filter((name) => name.startsWith(PREVIOUS));
  for (const name of aside) {
    await restoreInterruptedSwap(path.join(parent, name.slice(PREVIOUS.length))).catch((err: unknown) => onFailure(name, err));
  }
}

async function settleInterruptedSwap(dir: string, previous: string): Promise<void> {
  if (isPresent(dir)) await removeTree(previous);
  else await renameIfPresent(previous, dir);
}

async function fillAndSwap<T>(dir: string, staging: string, previous: string, fill: (staging: string) => Promise<T>, mustBeNew: boolean): Promise<T> {
  const filled = await fill(staging);
  if (mustBeNew) await moveToFreeName(staging, dir);
  else await swapIn(staging, dir, previous);
  return filled;
}

const takenError = (dir: string): Error => Object.assign(new Error(`${dir} already exists`), { code: "EEXIST" });

/** A folder that appears between the check and the rename is kept too, unless it is empty: `rename` refuses any other, and
 *  how it says so differs by platform, so a refusal with the name now taken reads as taken. */
async function moveToFreeName(staging: string, dir: string): Promise<void> {
  if (isPresent(dir)) throw takenError(dir);
  await move(staging, dir).catch((err: unknown) => {
    throw isPresent(dir) ? takenError(dir) : err;
  });
}

async function swapIn(staging: string, dir: string, previous: string): Promise<void> {
  const hadPrevious = await renameIfPresent(dir, previous);
  try {
    await move(staging, dir);
  } catch (err) {
    if (hadPrevious) await move(previous, dir);
    throw err;
  }
}

/** Renamed to the disposable name before it is removed, so a half-removed folder is never taken for the only copy. */
async function discard(previous: string, staging: string): Promise<void> {
  if (await renameIfPresent(previous, staging)) await removeTree(staging);
}

async function renameIfPresent(from: string, dest: string): Promise<boolean> {
  try {
    await move(from, dest);
    return true;
  } catch (err) {
    if (isErrorWithCode(err) && err.code === "ENOENT") return false;
    throw err;
  }
}
