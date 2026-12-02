// One writer of a workspace's plugin ledger at a time, across processes: MulmoClaude's server, its
// `plugin` command and MulmoTerminal all edit the same plugins.json. The lock is a file beside the
// ledger created with O_EXCL. A lock older than the stale limit is taken to belong to a writer that
// died mid-edit; an edit takes milliseconds, so a live writer never holds it that long.
import { mkdir, open, rm, stat } from "node:fs/promises";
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

async function tryCreate(lockPath: string): Promise<boolean> {
  try {
    const handle = await open(lockPath, "wx");
    await handle.writeFile(`${process.pid}\n`);
    await handle.close();
    return true;
  } catch (err) {
    if (isRecord(err) && err.code === "EEXIST") return false;
    throw err;
  }
}

async function removeIfStale(lockPath: string, nowMs: number, staleMs: number): Promise<void> {
  try {
    const info = await stat(lockPath);
    if (nowMs - info.mtimeMs > staleMs) await rm(lockPath, { force: true });
  } catch {
    // Released between the failed create and this look: the next create will tell.
  }
}

const defaultSleep = (delayMs: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, delayMs));

/** Runs `work` holding the ledger's lock; throws LedgerBusyError when another writer keeps it past the wait. */
export async function withLedgerLock<T>(ledgerPath: string, work: () => Promise<T>, deps: LedgerLockDeps = {}): Promise<T> {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? defaultSleep;
  const lockPath = ledgerLockPath(ledgerPath);
  await mkdir(path.dirname(lockPath), { recursive: true });
  const deadline = now() + (deps.waitMs ?? LEDGER_LOCK_WAIT_MS);
  while (!(await tryCreate(lockPath))) {
    await removeIfStale(lockPath, now(), deps.staleMs ?? STALE_LEDGER_LOCK_MS);
    if (now() >= deadline) throw new LedgerBusyError(`another install or removal is editing ${ledgerPath}; try again when it finishes`);
    await sleep(LEDGER_LOCK_RETRY_MS);
  }
  try {
    return await work();
  } finally {
    await rm(lockPath, { force: true });
  }
}
