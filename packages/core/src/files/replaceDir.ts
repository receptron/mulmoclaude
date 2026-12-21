import { chmod, lstat, mkdir, readdir, rename, rm } from "node:fs/promises";
import { lstatSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { isErrorWithCode } from "@mulmoclaude/common";
import { workspaceEntryPath } from "./workspaceBoundary.js";

export interface ReplaceDirOptions {
  /** The folder was chosen because nothing was there: whatever has appeared since is kept, and the call rejects with `EEXIST`.
   *  An empty folder is the exception: it is taken. */
  mustBeNew?: boolean;
  /** The new folder is in place, but the old one this run set aside could not be removed: it stays under its set-aside name
   *  when it could not be moved, or under this run's filling name when it could not be emptied. Neither stops a later run. */
  onLeftover: (err: unknown) => void;
}

const REPLACING = ".mulmoclaude-replacing-";
const PREVIOUS = ".mulmoclaude-previous-";

const OWNER_ALL = 0o700;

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

/** A name beside `dir` no one else has, of a bounded length whatever `dir` is called. */
const ownName = (dir: string, prefix: string): string => path.join(path.dirname(dir), `${prefix}${randomUUID()}`);

/** Fills a folder beside `dir` and swaps it in once it is complete; a rejection means the new one did not go in.
 *
 *  It moves and removes only `dir` and the two folders it makes in this run, each under a name of its own: the one it fills,
 *  and the one the folder at `dir` is set aside under during the swap. Nothing else beside `dir` is looked at or touched.
 *  A crash between the two moves of the swap leaves `dir` missing and its previous copy under the set-aside name: nothing
 *  puts it back, so it is left for the user.
 *
 *  The caller must not run two at once on one folder. */
export async function replaceDir<T>(dir: string, fill: (staging: string) => Promise<T>, { mustBeNew = false, onLeftover }: ReplaceDirOptions): Promise<T> {
  const previous = ownName(dir, PREVIOUS);
  await mkdir(workspaceEntryPath(path.dirname(dir)), { recursive: true });
  const staging = ownName(dir, REPLACING);
  await mkdir(workspaceEntryPath(staging));
  const filled = await fillAndSwap(dir, staging, previous, fill, mustBeNew).catch(async (err: unknown) => {
    await removeTree(staging).catch(() => undefined);
    throw err;
  });
  await discard(previous, staging).catch(onLeftover);
  return filled;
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

/** What this run set aside, if anything: renamed to its filling name, free again once its folder went in, then removed. */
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
