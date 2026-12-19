// Cross-process exclusion for a file that is read-modify-written whole (#2679, #3835).
//
// Two hosts sharing a workspace could each read the same snapshot and the later
// write would drop the earlier one's entry. Scoped to the file mutation, which is
// held for milliseconds: no "another host is busy" result to thread through, and a
// stale lock can be reclaimed on a short timer instead of needing a heartbeat.
//
// What it does NOT do: stop two hosts doing the work that led to the write.
import { hasStringProp } from "@mulmoclaude/common";
import { open, readFile, stat, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const LOCK_MODE = 0o600;
/** How long a lock may sit untouched before another process may reclaim it.
 *
 *  Sized against the HOLD time, which is one read plus one atomic write — a few
 *  milliseconds. Generous by three orders of magnitude so a slow disk never
 *  looks like a crash, while a host that died mid-write blocks the others for
 *  at most this long. */
const LOCK_STALE_MS = 10_000;
/** How long a caller waits before giving up and proceeding unlocked. */
const LOCK_WAIT_MS = 5_000;
const LOCK_RETRY_MS = 20;

/** Deliberately just the holder. There is no timestamp in here: an age written
 *  by one host and read by another is two different wall clocks compared as if
 *  they were one, which breaks staleness in BOTH directions — a live lock
 *  reclaimed early, or a dead one that never expires (Codex review #2690). The
 *  filesystem's own mtime is the single authority instead. */
interface LockFile {
  /** Not a secret — it only has to be unique per acquisition, so that a release
   *  removes its OWN lock and never the one that replaced it. */
  holder: string;
}

/** The clock and the sleep, injected so the timing rules can be exercised
 *  without real waits. */
export interface LockClock {
  now: () => number;
  sleep: (delay_ms: number) => Promise<void>;
}

/** What the lock reports through and what it calls itself in those reports. */
export interface FileLockOptions {
  /** Names the file kind in messages: "<label> lock". */
  label: string;
  warn: (message: string, data: Record<string, unknown>) => void;
  clock: LockClock;
  /** Asked again at every creation and removal, since the lock waits between tries; what it throws is not "lock unavailable". */
  resolve?: (lockPath: string) => string;
  /** True for an error `resolve` throws, which then propagates instead of failing open. */
  isFatal?: (error: unknown) => boolean;
}

export const liveLockClock: LockClock = {
  now: () => Date.now(),
  sleep: (delay_ms) => new Promise((resolve) => setTimeout(resolve, delay_ms)),
};

const isEexist = (error: unknown): boolean => typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";

/** The file's bytes, or null when it is not there. */
async function readLockRaw(lockPath: string): Promise<string | null> {
  try {
    return await readFile(lockPath, "utf-8");
  } catch {
    return null;
  }
}

/** Absent means unheld; UNREADABLE does not — see `stealIfStale`. */
function parseLock(raw: string): LockFile | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return hasStringProp(parsed, "holder") ? { holder: parsed.holder } : null;
  } catch {
    return null;
  }
}

async function readLock(lockPath: string): Promise<LockFile | null> {
  const raw = await readLockRaw(lockPath);
  return raw === null ? null : parseLock(raw);
}

/** Take the lock, or answer false because someone else holds a live one. */
async function tryAcquire(lockPath: string, holder: string, options: FileLockOptions): Promise<boolean> {
  const resolved = options.resolve?.(lockPath) ?? lockPath;
  try {
    const handle = await open(resolved, "wx", LOCK_MODE);
    try {
      await handle.writeFile(JSON.stringify({ holder }));
    } finally {
      await handle.close();
    }
    return true;
  } catch (error) {
    if (!isEexist(error)) throw error;
    return false;
  }
}

/** How long this lock has existed, per the filesystem that holds it.
 *
 *  From mtime rather than anything the holder wrote down, and for every lock
 *  rather than only the unreadable ones. A timestamp written by one host and
 *  compared against another host's clock is two wall clocks pretending to be
 *  one: skew either way reclaims a live lock or immortalises a dead one (Codex
 *  review #2690). Every host reading this workspace sees the SAME mtime.
 *
 *  This still assumes the reader's clock and the filesystem's are within a TTL
 *  of each other — true by construction on a local disk, and a sub-second NTP
 *  question on a network mount, against a window of ten seconds.
 *
 *  Reading mtime also covers the moment `open("wx")` has created the file but
 *  its payload has not landed yet: "unreadable" is a state every healthy lock
 *  passes through, and one being born reads as newborn rather than dead.
 *
 *  Null when the file is gone, which is not an age but an absence. */
async function lockAgeMs(lockPath: string, clock: LockClock): Promise<number | null> {
  const stamped = await stat(lockPath).catch(() => null);
  return stamped === null ? null : clock.now() - stamped.mtimeMs;
}

/** Drop a lock that has sat untouched past the TTL, whatever it says.
 *
 *  Readable or not, nothing is reclaimed until it is demonstrably stale. For a
 *  readable one the holder is re-read and compared before the unlink, so a
 *  holder that renewed in between is not evicted. That narrows the window
 *  rather than closing it — two processes can still both decide to clear the
 *  same corpse. The cost of losing that race is one lost update, which is what
 *  this file reduces rather than a new failure, and reaching it takes a host
 *  dying mid-write plus a full TTL of waiting. */
async function stealIfStale(lockPath: string, options: FileLockOptions): Promise<void> {
  const { clock } = options;
  const raw = await readLockRaw(lockPath);
  if (raw === null) return;
  const held = parseLock(raw);
  const age_ms = await lockAgeMs(lockPath, clock);
  if (age_ms === null || age_ms < LOCK_STALE_MS) return;
  // A lock nobody can read is a lock nobody can release — `release` only removes
  // a file whose holder matches — so once it IS stale it has to be cleared here
  // or it would cost every later mutation the full wait before giving up.
  if (held === null) {
    options.warn(`reclaiming an unreadable ${options.label} lock`, { lockPath, age_ms });
    await unlink(options.resolve?.(lockPath) ?? lockPath).catch(() => undefined);
    return;
  }
  const stillHeld = await readLock(lockPath);
  if (stillHeld?.holder !== held.holder) return;
  options.warn(`reclaiming a ${options.label} lock whose holder went quiet`, { lockPath, age_ms });
  await unlink(options.resolve?.(lockPath) ?? lockPath).catch(() => undefined);
}

async function release(lockPath: string, holder: string, options: FileLockOptions): Promise<void> {
  const held = await readLock(lockPath);
  // Only ever remove OUR lock: after a steal the file may belong to whoever
  // took it next, and unlinking that would hand the same lock to two holders.
  if (held?.holder !== holder) return;
  try {
    await unlink(options.resolve?.(lockPath) ?? lockPath);
  } catch (error) {
    options.warn(`could not remove the ${options.label} lock`, { lockPath, error: String(error) });
  }
}

/** Run `mutate` with no other process mutating the same file.
 *
 *  Fails OPEN. A workspace that cannot create the lock file — a read-only
 *  mount, a missing directory, an exhausted disk — still writes, the way it did
 *  before the lock existed; the lock removes a race, it is not a precondition
 *  for correctness. The same applies to waiting the timeout out: proceeding
 *  unlocked risks the lost update this exists to prevent, whereas refusing
 *  would stop the write outright.
 *
 *  Note what this cannot promise. `O_EXCL` is atomic on a local filesystem and
 *  on NFSv3+, but a workspace living in a consumer sync folder (Dropbox,
 *  iCloud, Drive) has no such guarantee — there the file is replicated after
 *  the fact and both hosts believe they hold it. */
export async function withFileLock<T>(lockPath: string, mutate: () => Promise<T>, options: FileLockOptions): Promise<T> {
  const holder = randomUUID();
  const deadline = options.clock.now() + LOCK_WAIT_MS;
  let holding = false;
  try {
    holding = await acquireBefore(lockPath, holder, deadline, options);
    if (!holding) options.warn(`proceeding without the ${options.label} lock — another host is holding it`, { lockPath });
    return await mutate();
  } finally {
    if (holding) await release(lockPath, holder, options);
  }
}

/** Poll until the lock is ours or the deadline passes. */
async function acquireBefore(lockPath: string, holder: string, deadline: number, options: FileLockOptions): Promise<boolean> {
  for (;;) {
    try {
      if (await tryAcquire(lockPath, holder, options)) return true;
      await stealIfStale(lockPath, options);
    } catch (error) {
      if (options.isFatal?.(error) === true) throw error;
      options.warn(`could not take the ${options.label} lock — mutating without it`, { lockPath, error: String(error) });
      return false;
    }
    if (options.clock.now() >= deadline) return false;
    await options.clock.sleep(LOCK_RETRY_MS);
  }
}

/** `<file>.lock`, so each file is serialised on its own. */
export const fileLockPath = (filePath: string): string => `${filePath}.lock`;
