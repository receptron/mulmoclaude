// What the agent last saw of each presented document, so the Chat button can
// send only what changed since. Kept in `localStorage` so a remount or a page
// reload does not turn edits saved earlier into "already seen".

export type BaselineStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface BaselineStore {
  get: (documentKey: string) => string | null;
  set: (documentKey: string, text: string) => void;
}

export interface BaselineLimits {
  maxEntries: number;
  /** Total characters across every stored baseline — `localStorage` quotas are a few MB. */
  maxChars: number;
}

export const BASELINE_KEY_PREFIX = "mulmoclaude.markdown.chatBaseline:";
export const BASELINE_INDEX_KEY = "mulmoclaude.markdown.chatBaseline.index";
export const DEFAULT_BASELINE_LIMITS: BaselineLimits = { maxEntries: 50, maxChars: 1_000_000 };

interface SizedKey {
  key: string;
  size: number;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function readIndex(storage: BaselineStorage): string[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(BASELINE_INDEX_KEY) ?? "[]");
    return isStringArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** Oldest-first index after `incoming` is written, and the keys to drop so the
 *  count and the total size stay within `limits`. `incoming` itself is never dropped. */
export function planEviction(older: SizedKey[], incoming: SizedKey, limits: BaselineLimits): { index: string[]; evicted: string[] } {
  const kept = older.filter((entry) => entry.key !== incoming.key);
  const evicted: string[] = [];
  const total = (): number => kept.reduce((sum, entry) => sum + entry.size, incoming.size);
  while (kept.length > 0 && (kept.length + 1 > limits.maxEntries || total() > limits.maxChars)) {
    const oldest = kept.shift();
    if (oldest) evicted.push(oldest.key);
  }
  return { index: [...kept.map((entry) => entry.key), incoming.key], evicted };
}

const removeEntry = (storage: BaselineStorage, key: string): void => storage.removeItem(BASELINE_KEY_PREFIX + key);

function trySet(storage: BaselineStorage, key: string, text: string): boolean {
  try {
    storage.setItem(BASELINE_KEY_PREFIX + key, text);
    return true;
  } catch {
    return false;
  }
}

/** Writes before it evicts, so a refused write is the only reason anything goes:
 *  then the oldest entries go one at a time until it fits. Returns the keys it
 *  removed, `key` included when nothing made room — a baseline older than what
 *  the agent saw would send already-seen edits again, so the stale one goes too. */
function writeMakingRoom(storage: BaselineStorage, key: string, text: string, oldestFirst: string[]): string[] {
  const removed: string[] = [];
  while (!trySet(storage, key, text)) {
    const oldest = oldestFirst[removed.length];
    if (oldest === undefined) {
      removeEntry(storage, key);
      return [...removed, key];
    }
    removeEntry(storage, oldest);
    removed.push(oldest);
  }
  return removed;
}

function persist(storage: BaselineStorage, key: string, text: string, limits: BaselineLimits): void {
  const older = readIndex(storage).map((oldKey) => ({ key: oldKey, size: storage.getItem(BASELINE_KEY_PREFIX + oldKey)?.length ?? 0 }));
  const plan = planEviction(older, { key, size: text.length }, limits);
  const othersOldestFirst = plan.index.filter((indexed) => indexed !== key);
  const removed = writeMakingRoom(storage, key, text, [...plan.evicted, ...othersOldestFirst]);
  plan.evicted.forEach((oldKey) => removeEntry(storage, oldKey));
  try {
    storage.setItem(BASELINE_INDEX_KEY, JSON.stringify(plan.index.filter((indexed) => !removed.includes(indexed))));
  } catch (error) {
    // An entry the index does not list is never counted or evicted again.
    removeEntry(storage, key);
    throw error;
  }
}

function readStored(storage: BaselineStorage | null, key: string): string | null {
  try {
    return storage?.getItem(BASELINE_KEY_PREFIX + key) ?? null;
  } catch {
    return null;
  }
}

/** Storage is read first so another tab's newer baseline wins; `memory` serves
 *  when storage is missing, throws, or could not take the write. */
export function createBaselineStore(storage: BaselineStorage | null, limits: BaselineLimits = DEFAULT_BASELINE_LIMITS): BaselineStore {
  const memory = new Map<string, string>();
  return {
    get: (documentKey) => readStored(storage, documentKey) ?? memory.get(documentKey) ?? null,
    set(documentKey, text) {
      memory.set(documentKey, text);
      try {
        if (storage) persist(storage, documentKey, text, limits);
      } catch {
        // Storage unusable: the in-memory copy still serves this page.
      }
    },
  };
}
