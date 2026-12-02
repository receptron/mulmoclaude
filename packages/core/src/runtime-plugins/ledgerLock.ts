// One writer of a workspace's plugin ledger at a time, across processes: MulmoClaude's server, its
// `plugin` command and MulmoTerminal all edit the same plugins.json. The lock is a file beside the
// ledger created with O_EXCL, holding a token only its holder knows. A lock older than the stale limit
// is taken to belong to a writer that died mid-edit; an edit takes milliseconds, so a live writer
// never holds it that long.
//
// Two rules keep a takeover from ever removing a live writer's lock: a holder removes the lock only
// while it still carries its own token, and a stale lock is renamed aside atomically and removed only
// if what was moved is the very file that was seen to be stale — otherwise it is put back.
import { randomUUID, timingSafeEqual } from "node:crypto";
import { link, mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import type { Stats } from "node:fs";
import path from "node:path";
import { isRecord } from "@mulmoclaude/common";

/** How long a writer waits for another to finish before giving up. */
export const LEDGER_LOCK_WAIT_MS = 10_000;
/** A lock this old is a dead writer's, and is removed. */
export const STALE_LEDGER_LOCK_MS = 30_000;
const LEDGER_LOCK_RETRY_MS = 50;

export class LedgerBusyError extends Error {}

export interface LedgerLockDeps {
  now?: () => number;
  sleep?: (delayMs: number) => Promise<void>;
  waitMs?: number;
  staleMs?: number;
}

export const ledgerLockPath = (ledgerPath: string): string => `${ledgerPath}.lock`;

const hasCode = (err: unknown, code: string): boolean => isRecord(err) && err.code === code;

/** Creates the lock holding `token`; false when another writer holds it. A failed write leaves no lock. */
async function tryCreate(lockPath: string, token: string): Promise<boolean> {
  const opened = await open(lockPath, "wx").catch((err: unknown) => {
    if (hasCode(err, "EEXIST")) return null;
    throw err;
  });
  if (opened === null) return false;
  try {
    await opened.writeFile(token);
  } catch (err) {
    await opened.close().catch(() => undefined);
    await rm(lockPath, { force: true });
    throw err;
  }
  await opened.close();
  return true;
}

const sameFile = (left: Stats, right: Stats): boolean => left.ino === right.ino && left.mtimeMs === right.mtimeMs;

/** Moves a stale lock aside and removes it — unless what moved is not the file seen to be stale, which
 *  goes back. A failure anywhere means another writer got there first; the next create will tell. */
async function removeIfStale(lockPath: string, nowMs: number, staleMs: number): Promise<void> {
  const seen = await stat(lockPath).catch(() => null);
  if (seen === null || nowMs - seen.mtimeMs <= staleMs) return;
  const aside = `${lockPath}.stale-${randomUUID()}`;
  const moved = await rename(lockPath, aside).then(
    () => true,
    () => false,
  );
  if (!moved) return;
  const movedStat = await stat(aside).catch(() => null);
  if (movedStat !== null && !sameFile(movedStat, seen)) await link(aside, lockPath).catch(() => undefined);
  await rm(aside, { force: true });
}

/** Removes the lock only while it still carries `token`: after a takeover it is someone else's. */
async function release(lockPath: string, token: string): Promise<void> {
  const held = await readFile(lockPath).catch(() => null);
  const ours = Buffer.from(token);
  if (held !== null && held.length === ours.length && timingSafeEqual(held, ours)) await rm(lockPath, { force: true });
}

const defaultSleep = (delayMs: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, delayMs));

/** Runs `work` holding the ledger's lock; throws LedgerBusyError when another writer keeps it past the wait. */
export async function withLedgerLock<T>(ledgerPath: string, work: () => Promise<T>, deps: LedgerLockDeps = {}): Promise<T> {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? defaultSleep;
  const lockPath = ledgerLockPath(ledgerPath);
  const token = `${process.pid} ${randomUUID()}\n`;
  await mkdir(path.dirname(lockPath), { recursive: true });
  const deadline = now() + (deps.waitMs ?? LEDGER_LOCK_WAIT_MS);
  while (!(await tryCreate(lockPath, token))) {
    await removeIfStale(lockPath, now(), deps.staleMs ?? STALE_LEDGER_LOCK_MS);
    if (now() >= deadline) throw new LedgerBusyError(`another install or removal is editing ${ledgerPath}; try again when it finishes`);
    await sleep(LEDGER_LOCK_RETRY_MS);
  }
  try {
    return await work();
  } finally {
    await release(lockPath, token);
  }
}
