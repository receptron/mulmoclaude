import { chmod, lstat, mkdir, readdir, rename, rm } from "node:fs/promises";
import { lstatSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { isErrorWithCode } from "@mulmoclaude/common";
import { listFolderOrEmpty } from "./missing.js";
import { liesWithin, workspaceEntryPath } from "./workspaceBoundary.js";

export interface ReplaceDirOptions {
  /** The folder was chosen because nothing was there: whatever has appeared since is kept, and the call rejects with `EEXIST`.
   *  An empty folder is the exception: it is taken. */
  mustBeNew?: boolean;
  /** The new folder is in place, but the old one, set aside by this run, could not be removed. It stays under the set-aside
   *  name, and the next run refuses until someone removes it. */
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

/** True when nothing is at `target`, or a folder or a link is: a file there is no folder a swap set aside, and is never moved or removed. */
const mayBeSetAside = (target: string): boolean => {
  const found = lstatSync(target, { throwIfNoEntry: false });
  return found === undefined || found.isDirectory() || found.isSymbolicLink();
};

/** What an interrupted swap can leave beside `dir` under a name that brings it back. Deleting `dir` for good has to delete it
 *  too, or it comes back. A name too long to exist, or taken by a file, is left out. */
export const setAsideBeside = (dir: string): string[] => [beside(dir, PREVIOUS)].filter(fits).filter(mayBeSetAside);

/** A folder beside `dir` no one else has: it is the only thing a replacement ever fills, and the only one it removes on failure. */
const ownStaging = (dir: string): string => path.join(path.dirname(dir), `${REPLACING}${randomUUID()}`);

/** True when `dir` really lies inside the set-aside copy beside it, which the swap moves and then removes. */
export const leadsIntoSetAside = (dir: string): boolean => setAsideBeside(dir).some((copy) => liesWithin(copy, dir));

/** Fills a folder beside `dir` and swaps it in once it is complete; a rejection means the new one did not go in.
 *
 *  It fills a folder of its own, under a name no one else has, and removes nothing it did not make: a folder left beside `dir`
 *  by an earlier run, or put there by anyone, stays. The `PREVIOUS` name is there only during the swap, and while `dir` is
 *  missing it is the only copy, so a run that finds it so puts it back first; while `dir` is there too, it refuses.
 *
 *  The `PREVIOUS` name is fixed: the caller must not run two at once on one folder, whatever case its name is in. */
export async function replaceDir<T>(dir: string, fill: (staging: string) => Promise<T>, { mustBeNew = false, onLeftover }: ReplaceDirOptions): Promise<T> {
  const previous = beside(dir, PREVIOUS);
  if (leadsIntoSetAside(dir)) throw new Error(`${dir} leads into the copy set aside beside it, which replacing it would remove; nothing was changed`);
  await settleInterruptedSwap(dir, previous);
  await mkdir(workspaceEntryPath(path.dirname(dir)), { recursive: true });
  const staging = ownStaging(dir);
  await mkdir(workspaceEntryPath(staging));
  const { filled, displaced } = await fillAndSwap(dir, staging, previous, fill, mustBeNew).catch(async (err: unknown) => {
    await removeTree(staging).catch(() => undefined);
    throw err;
  });
  if (displaced) await discard(previous, staging).catch(onLeftover);
  return filled;
}

/** Puts back `dir` when an interrupted swap left it aside, and removes nothing. */
export async function restoreInterruptedSwap(dir: string): Promise<void> {
  const previous = beside(dir, PREVIOUS);
  if (fits(previous) && !isPresent(dir) && isPresent(previous) && mayBeSetAside(previous)) await renameIfPresent(previous, dir);
}

/** The folders of `parent` that `restoreInterruptedSwaps` would move: left aside by an interrupted swap, with nothing at their own name. */
export async function setAsidesIn(parent: string): Promise<string[]> {
  const names = (await listFolderOrEmpty(parent)).filter((name) => name.startsWith(PREVIOUS));
  const restorable = names.filter((name) => mayBeSetAside(path.join(parent, name)));
  return restorable.filter((name) => !isPresent(path.join(parent, name.slice(PREVIOUS.length)))).map((name) => path.join(parent, name));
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
  if (!mayBeSetAside(previous)) throw new Error(`${previous} is a file, not a folder set aside by a replacement; it is kept and nothing was changed`);
  if (!isPresent(dir)) {
    await renameIfPresent(previous, dir);
    return;
  }
  if (isPresent(previous)) throw new Error(`${previous} was left beside ${dir} by an interrupted replacement; it is kept and nothing was changed`);
}

/** `displaced`: this run set the folder that was at `dir` aside, so the set-aside name holds what it moved and nothing else. */
async function fillAndSwap<T>(
  dir: string,
  staging: string,
  previous: string,
  fill: (staging: string) => Promise<T>,
  mustBeNew: boolean,
): Promise<{ filled: T; displaced: boolean }> {
  const filled = await fill(staging);
  if (mustBeNew) {
    await moveToFreeName(staging, dir);
    return { filled, displaced: false };
  }
  return { filled, displaced: await swapIn(staging, dir, previous) };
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

async function swapIn(staging: string, dir: string, previous: string): Promise<boolean> {
  const hadPrevious = await renameIfPresent(dir, previous);
  try {
    await move(staging, dir);
  } catch (err) {
    if (hadPrevious) await move(previous, dir);
    throw err;
  }
  return hadPrevious;
}

/** Renamed to this run's own name, free again once its folder went in, before it is removed, so a half-removed folder is never
 *  taken for the only copy. */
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
