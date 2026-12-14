// One run per window across every host reading the same skills. Two hosts
// ticking together would each decide a window is due, so "due" is not enough:
// a host runs a window only after it CREATED the window's claim file, and an
// exclusive create has exactly one winner.

import { createHash } from "node:crypto";
import { lstat, mkdir, open, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { isErrorWithCode } from "@mulmoclaude/common";
import { SCHEDULER_CONFIG_DIR } from "./adapter.js";
import { ONE_DAY_MS } from "./time-units.js";

export const SKILL_CLAIMS_DIR = path.join(SCHEDULER_CONFIG_DIR, "claims");
/** How long a claim is kept: well past any window a tick could still be deciding. */
export const CLAIM_RETENTION_MS = 7 * ONE_DAY_MS;
const CLAIM_DIR_HEX_LENGTH = 32;
const DIGITS_ONLY = /^\d+$/;

/** A task id as one directory name. A digest, because an id is free text: `..`,
 *  a name too long for the filesystem, or a Windows reserved name would all
 *  survive any escaping. */
export function claimDirName(taskId: string): string {
  return createHash("sha256").update(taskId).digest("hex").slice(0, CLAIM_DIR_HEX_LENGTH);
}

// Every directory from the root's `config` down to the task's own.
function claimDirChain(root: string, taskId: string): string[] {
  const segments = [...SKILL_CLAIMS_DIR.split(path.sep), claimDirName(taskId)];
  return segments.map((_segment, index) => path.join(root, ...segments.slice(0, index + 1)));
}

// A link anywhere in the chain would send the claim — and the prune's unlinks —
// outside the tree. Checked, not prevented: a link swapped in between this check
// and the open is out of scope, as the workspace is the user's own.
async function assertPlainDirectories(dirs: readonly string[]): Promise<void> {
  const stats = await Promise.all(dirs.map((dir) => lstat(dir)));
  const linked = dirs.find((_dir, index) => !stats[index]?.isDirectory());
  if (linked !== undefined) throw new Error(`skill claim directory is not a plain directory: ${linked}`);
}

// Top down, one level at a time, each checked before the next is made under it — so a
// linked ancestor is refused before anything is created through it.
async function makePlainDirectories(dirs: readonly string[]): Promise<void> {
  await dirs.reduce<Promise<void>>(
    (previous, dir) =>
      previous.then(async () => {
        await mkdir(dir).catch((err: unknown) => {
          if (!(isErrorWithCode(err) && err.code === "EEXIST")) throw err;
        });
        await assertPlainDirectories([dir]);
      }),
    Promise.resolve(),
  );
}

// Whole milliseconds: an interval that is not whole seconds can put a window on a fraction, and
// only an all-digit name is ever pruned.
const claimFileName = (windowMs: number): string => String(Math.floor(windowMs));

/** True when this process now owns `windowMs` for `taskId`; false when another
 *  process (or an earlier tick of this one) already does. The window is named by
 *  its epoch milliseconds, since an ISO time's colons are not a Windows filename.
 *  Throws when a directory on the way to the marker is a link; a marker that is
 *  itself a link counts as already claimed, and is not followed. */
export async function claimScheduledWindow(root: string, taskId: string, windowMs: number): Promise<boolean> {
  const chain = claimDirChain(root, taskId);
  const dir = chain[chain.length - 1] ?? root;
  await mkdir(root, { recursive: true });
  await makePlainDirectories(chain);
  try {
    const handle = await open(path.join(dir, claimFileName(windowMs)), "wx");
    await handle.close();
    return true;
  } catch (err) {
    if (isErrorWithCode(err) && err.code === "EEXIST") return false;
    throw err;
  }
}

/** Claim file names older than the retention window, given the newest window. */
export function staleClaimNames(names: readonly string[], newestWindowMs: number, retentionMs: number = CLAIM_RETENTION_MS): string[] {
  const cutoffMs = newestWindowMs - retentionMs;
  return names.filter((name) => DIGITS_ONLY.test(name) && Number(name) < cutoffMs);
}

/** Remove a task's claims older than the retention window, one at a time and
 *  regular files only. Best effort: a tree holding a link is left alone. */
export async function pruneClaims(root: string, taskId: string, newestWindowMs: number): Promise<void> {
  const chain = claimDirChain(root, taskId);
  const dir = chain[chain.length - 1] ?? root;
  const safe = await assertPlainDirectories(chain).then(
    () => true,
    () => false,
  );
  if (!safe) return;
  const names = await readdir(dir).catch((): string[] => []);
  await staleClaimNames(names, newestWindowMs).reduce<Promise<void>>(
    (previous, name) => previous.then(() => unlinkRegularFile(path.join(dir, name))),
    Promise.resolve(),
  );
}

/** How often one task's old claims are pruned: a prune reads the task's whole claim directory. */
export const CLAIM_PRUNE_EVERY_MS = ONE_DAY_MS;

/** `pruneClaims` at most once per `CLAIM_PRUNE_EVERY_MS` for a task under a root, by the windows
 *  recorded in `lastPruneMs` (the caller's, one per scheduler). Rejects as `pruneClaims` does. */
export async function pruneClaimsOccasionally(lastPruneMs: Map<string, number>, root: string, taskId: string, windowMs: number): Promise<void> {
  // Per root as well as per task: one claimer may serve the same id under two roots.
  const key = JSON.stringify([root, taskId]);
  const lastMs = lastPruneMs.get(key);
  if (lastMs !== undefined && windowMs - lastMs < CLAIM_PRUNE_EVERY_MS) return;
  lastPruneMs.set(key, windowMs);
  await pruneClaims(root, taskId, windowMs);
}

async function unlinkRegularFile(file: string): Promise<void> {
  const stats = await lstat(file).catch(() => null);
  if (stats?.isFile()) await unlink(file).catch(() => undefined);
}
