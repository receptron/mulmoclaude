// One run per window across every host reading the same skills. Two hosts
// ticking together would each decide a window is due, so "due" is not enough:
// a host runs a window only after it CREATED the window's claim file, and an
// exclusive create has exactly one winner.

import { mkdir, open, readdir, unlink } from "node:fs/promises";
import path from "node:path";
import { isErrorWithCode } from "@mulmoclaude/common";

export const SKILL_CLAIMS_DIR = path.join("config", "scheduler", "claims");
const ONE_DAY_MS = 86_400_000;
/** How long a claim is kept: well past any window a tick could still be deciding. */
export const CLAIM_RETENTION_MS = 7 * ONE_DAY_MS;

function claimDir(root: string, taskId: string): string {
  return path.join(root, SKILL_CLAIMS_DIR, encodeURIComponent(taskId));
}

/** True when this process now owns `windowMs` for `taskId`; false when another
 *  process (or an earlier tick of this one) already does. The window is named by
 *  its epoch milliseconds, since an ISO time's colons are not a Windows filename. */
export async function claimScheduledWindow(root: string, taskId: string, windowMs: number): Promise<boolean> {
  const dir = claimDir(root, taskId);
  await mkdir(dir, { recursive: true });
  try {
    const handle = await open(path.join(dir, String(windowMs)), "wx");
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
  return names.filter((name) => /^\d+$/.test(name) && Number(name) < cutoffMs);
}

/** Remove a task's claims older than the retention window. Best effort. */
export async function pruneClaims(root: string, taskId: string, newestWindowMs: number): Promise<void> {
  const dir = claimDir(root, taskId);
  const names = await readdir(dir).catch(() => []);
  await Promise.all(staleClaimNames(names, newestWindowMs).map((name) => unlink(path.join(dir, name)).catch(() => undefined)));
}
