import { chmod, lstat, mkdir, readdir, rename, rm } from "node:fs/promises";
import { lstatSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { isErrorWithCode } from "@mulmoclaude/common";
import { liesWithin, workspaceEntryPath } from "./workspaceBoundary.js";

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

// A set-aside copy is named `PREVIOUS<name>.<uuid>`: only a swap makes such a name, so a folder found at one is a copy a swap set
// aside, and anything else beside `dir`, whatever it is called, is never moved or removed.
const SET_ASIDE = /^\.mulmoclaude-previous-(.+)\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The name the copy at `name` would be set aside under, or null when the entry is not one. */
const setAsideOf = (name: string): string | null => SET_ASIDE.exec(name)?.[1] ?? null;

const isFolderOrLink = (target: string): boolean => {
  const found = lstatSync(target, { throwIfNoEntry: false });
  return found !== undefined && (found.isDirectory() || found.isSymbolicLink());
};

const namesIn = (parent: string): string[] => {
  try {
    return readdirSync(workspaceEntryPath(parent));
  } catch (err) {
    // Missing, or under a file: no folder, so nothing was set aside there.
    if (isErrorWithCode(err) && (err.code === "ENOENT" || err.code === "ENOTDIR")) return [];
    throw err;
  }
};

/** The copies swaps set aside from `dir` and did not remove. Deleting `dir` for good has to delete them too, or one comes back. */
export const setAsideBeside = (dir: string): string[] =>
  namesIn(path.dirname(dir))
    .filter((name) => setAsideOf(name) === path.basename(dir))
    .map((name) => path.join(path.dirname(dir), name))
    .filter(isFolderOrLink);

const newSetAside = (dir: string): string => path.join(path.dirname(dir), `${PREVIOUS}${path.basename(dir)}.${randomUUID()}`);

/** A folder beside `dir` no one else has: it is the only thing a replacement ever fills, and the only one it removes on failure. */
const ownStaging = (dir: string): string => path.join(path.dirname(dir), `${REPLACING}${randomUUID()}`);

/** True when `dir` really lies inside a copy set aside beside it, which putting back moves. */
export const leadsIntoSetAside = (dir: string): boolean => setAsideBeside(dir).some((copy) => liesWithin(copy, dir));

/** Fills a folder beside `dir` and swaps it in once it is complete; a rejection means the new one did not go in.
 *
 *  It moves and removes only `dir` and the names it made in this run (a filling folder and a set-aside copy, each with a unique
 *  name): nothing else beside `dir` is touched. While `dir` is missing, a copy an interrupted swap set aside is the only one, so
 *  it is put back first; with more than one, it refuses and keeps them all.
 *
 *  The caller must not run two at once on one folder, whatever case its name is in. */
export async function replaceDir<T>(dir: string, fill: (staging: string) => Promise<T>, { mustBeNew = false, onLeftover }: ReplaceDirOptions): Promise<T> {
  if (leadsIntoSetAside(dir)) throw new Error(`${dir} leads into a copy set aside beside it, which putting it back would move; nothing was changed`);
  await restoreInterruptedSwap(dir);
  const previous = newSetAside(dir);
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

/** Puts back `dir` when an interrupted swap left it aside, and removes nothing. With more than one copy, which is the latest
 *  cannot be told, so it refuses and moves none. */
export async function restoreInterruptedSwap(dir: string): Promise<void> {
  if (isPresent(dir)) return;
  const [only, ...more] = setAsideBeside(dir);
  if (more.length > 0) throw new Error(`${dir} is missing and several copies of it were set aside; they are kept and nothing was moved`);
  if (only !== undefined) await renameIfPresent(only, dir);
}

/** The copies in `parent` that an interrupted swap set aside, with nothing at their own name. */
export async function setAsidesIn(parent: string): Promise<string[]> {
  const missing = namesIn(parent).filter((name) => {
    const own = setAsideOf(name);
    return own !== null && !isPresent(path.join(parent, own)) && isFolderOrLink(path.join(parent, name));
  });
  return missing.map((name) => path.join(parent, name));
}

/** Puts back every folder of `parent` that an interrupted swap left aside, and removes nothing. For a caller that looks through
 *  `parent` to decide which folder to replace: one left aside is still there, under its own name. One that cannot be put back is reported and
 *  does not stop the others. */
export async function restoreInterruptedSwaps(parent: string, onFailure: (name: string, err: unknown) => void): Promise<void> {
  const owners = [...new Set((await setAsidesIn(parent)).map((copy) => setAsideOf(path.basename(copy)) ?? ""))];
  for (const own of owners) {
    await restoreInterruptedSwap(path.join(parent, own)).catch((err: unknown) => onFailure(own, err));
  }
}

/** `displaced`: this run set the folder that was at `dir` aside, under a name of its own. */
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
