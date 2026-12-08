// What the agent last saw of each presented document, so the Chat button can
// send only what changed since. Kept in `localStorage` so a remount or a page
// reload does not turn edits saved earlier into "already seen".

export type BaselineStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface BaselineStore {
  get: (documentKey: string) => string | null;
  set: (documentKey: string, text: string) => void;
}

export const BASELINE_KEY_PREFIX = "mulmoclaude.markdown.chatBaseline:";
export const BASELINE_INDEX_KEY = "mulmoclaude.markdown.chatBaseline.index";
export const MAX_STORED_BASELINES = 50;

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

/** The index after `documentKey` was written: it moves to the end (newest), and
 *  everything past `maxEntries` falls off the front. Returns the evicted keys. */
export function touchIndex(index: string[], documentKey: string, maxEntries: number): { index: string[]; evicted: string[] } {
  const next = [...index.filter((key) => key !== documentKey), documentKey];
  const overflow = Math.max(0, next.length - maxEntries);
  return { index: next.slice(overflow), evicted: next.slice(0, overflow) };
}

function persist(storage: BaselineStorage, documentKey: string, text: string, maxEntries: number): void {
  const { index, evicted } = touchIndex(readIndex(storage), documentKey, maxEntries);
  evicted.forEach((key) => storage.removeItem(BASELINE_KEY_PREFIX + key));
  storage.setItem(BASELINE_KEY_PREFIX + documentKey, text);
  storage.setItem(BASELINE_INDEX_KEY, JSON.stringify(index));
}

/** `storage` null (or one that throws, e.g. over quota) still works for the
 *  life of the page through the in-memory copy. */
export function createBaselineStore(storage: BaselineStorage | null, maxEntries: number = MAX_STORED_BASELINES): BaselineStore {
  const memory = new Map<string, string>();
  return {
    get(documentKey) {
      const remembered = memory.get(documentKey);
      if (remembered !== undefined) return remembered;
      try {
        return storage?.getItem(BASELINE_KEY_PREFIX + documentKey) ?? null;
      } catch {
        return null;
      }
    },
    set(documentKey, text) {
      memory.set(documentKey, text);
      try {
        if (storage) persist(storage, documentKey, text, maxEntries);
      } catch {
        // Over quota or storage disabled: the in-memory copy above still serves this page.
      }
    },
  };
}
