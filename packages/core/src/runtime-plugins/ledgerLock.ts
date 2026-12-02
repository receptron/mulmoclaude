// One writer of a workspace's plugin ledger at a time, across processes: MulmoClaude's server, its
// `plugin` command and MulmoTerminal all edit the same plugins.json. The lock is a file beside the
// ledger created with O_EXCL, holding the holder's pid and a token.
//
// Nothing ever removes another writer's lock. Taking over a lock that looks abandoned cannot be made
// safe with files alone — every scheme tried let a third writer in while the first still worked — and
// an edit holds the lock for milliseconds, so a lock left behind means a writer crashed mid-edit. A
// writer that waits past the limit fails instead, and when the pid in the lock is not running, it says
// which file to remove.
import { randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, open, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { isRecord } from "@mulmoclaude/common";

/** How long a writer waits for another to finish before giving up. */
export const LEDGER_LOCK_WAIT_MS = 10_000;
const LEDGER_LOCK_RETRY_MS = 50;

export class LedgerBusyError extends Error {}

export interface LedgerLockDeps {
  now?: () => number;
  sleep?: (delayMs: number) => Promise<void>;
  waitMs?: number;
  /** Whether a process with this pid is running; injectable for tests. */
  isRunning?: (pid: number) => boolean;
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

/** Removes the lock only while it still carries `token`: if someone removed it by hand, it is not ours. */
async function release(lockPath: string, token: string): Promise<void> {
  const held = await readFile(lockPath).catch(() => null);
  const ours = Buffer.from(token);
  if (held !== null && held.length === ours.length && timingSafeEqual(held, ours)) await rm(lockPath, { force: true });
}

/** `kill(pid, 0)` sends nothing: ESRCH means no such process, EPERM means one we may not signal. */
export function processIsRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return hasCode(err, "EPERM");
  }
}

const PID_PREFIX = /^(\d+) /;

async function busyError(lockPath: string, ledgerPath: string, isRunning: (pid: number) => boolean): Promise<LedgerBusyError> {
  const held = await readFile(lockPath, "utf-8").catch(() => "");
  const pid = Number(PID_PREFIX.exec(held)?.[1] ?? Number.NaN);
  if (Number.isInteger(pid) && pid > 0 && !isRunning(pid)) {
    return new LedgerBusyError(`${lockPath} was left by a writer that is no longer running (pid ${pid}); remove it and try again`);
  }
  return new LedgerBusyError(`another install or removal is editing ${ledgerPath}; try again when it finishes`);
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
    if (now() >= deadline) throw await busyError(lockPath, ledgerPath, deps.isRunning ?? processIsRunning);
    await sleep(LEDGER_LOCK_RETRY_MS);
  }
  try {
    return await work();
  } finally {
    await release(lockPath, token);
  }
}
