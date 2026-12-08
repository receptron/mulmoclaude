import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BASELINE_INDEX_KEY, BASELINE_KEY_PREFIX, createBaselineStore, planEviction, type BaselineStorage } from "../src/plugins/markdown/chatBaseline.ts";

interface MemoryStorage extends BaselineStorage {
  items: Map<string, string>;
}

/** `capacity` is the total characters of VALUES it holds before `setItem` throws, like a quota. */
function memoryStorage(capacity = Number.POSITIVE_INFINITY): MemoryStorage {
  const items = new Map<string, string>();
  const used = (): number => [...items.values()].reduce((sum, value) => sum + value.length, 0);
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      if (used() - (items.get(key)?.length ?? 0) + value.length > capacity) throw new Error("QuotaExceededError");
      items.set(key, value);
    },
    removeItem: (key) => void items.delete(key),
  };
}

function throwingStorage(): BaselineStorage {
  const fail = (): never => {
    throw new Error("SecurityError");
  };
  return { getItem: fail, setItem: fail, removeItem: fail };
}

const sized = (key: string, size: number) => ({ key, size });
const UNLIMITED = { maxEntries: 100, maxChars: 1_000 };
const indexOf = (storage: MemoryStorage): unknown => JSON.parse(storage.items.get(BASELINE_INDEX_KEY) ?? "null");

describe("planEviction", () => {
  it("appends a new key as the newest", () => {
    assert.deepEqual(planEviction([sized("a", 1), sized("b", 1)], sized("c", 1), UNLIMITED), { index: ["a", "b", "c"], evicted: [] });
  });

  it("moves an existing key to the end instead of duplicating it", () => {
    assert.deepEqual(planEviction([sized("a", 1), sized("b", 1)], sized("a", 1), UNLIMITED), { index: ["b", "a"], evicted: [] });
  });

  it("evicts the oldest past the entry limit", () => {
    assert.deepEqual(planEviction([sized("a", 1), sized("b", 1)], sized("c", 1), { maxEntries: 2, maxChars: 100 }), { index: ["b", "c"], evicted: ["a"] });
  });

  it("evicts the oldest until the total size fits", () => {
    const older = [sized("a", 40), sized("b", 40), sized("c", 10)];
    assert.deepEqual(planEviction(older, sized("d", 30), { maxEntries: 10, maxChars: 50 }), { index: ["c", "d"], evicted: ["a", "b"] });
  });

  it("never evicts the incoming key, even when it alone is over the size limit", () => {
    assert.deepEqual(planEviction([sized("a", 1)], sized("big", 500), { maxEntries: 10, maxChars: 50 }), { index: ["big"], evicted: ["a"] });
  });
});

describe("createBaselineStore", () => {
  it("returns null for a document it has never seen", () => {
    assert.equal(createBaselineStore(memoryStorage()).get("doc"), null);
  });

  it("survives a new store over the same storage (a page reload)", () => {
    const storage = memoryStorage();
    createBaselineStore(storage).set("doc", "seen text");
    assert.equal(createBaselineStore(storage).get("doc"), "seen text");
  });

  it("keeps an empty baseline distinct from none", () => {
    const storage = memoryStorage();
    createBaselineStore(storage).set("doc", "");
    assert.equal(createBaselineStore(storage).get("doc"), "");
  });

  it("reads a newer value another tab wrote over its own earlier one", () => {
    const storage = memoryStorage();
    const thisTab = createBaselineStore(storage);
    thisTab.set("doc", "old");
    createBaselineStore(storage).set("doc", "newer");
    assert.equal(thisTab.get("doc"), "newer");
  });

  it("drops the oldest document past the entry limit", () => {
    const storage = memoryStorage();
    const store = createBaselineStore(storage, { maxEntries: 2, maxChars: 1_000 });
    store.set("a", "A");
    store.set("b", "B");
    store.set("c", "C");
    assert.equal(storage.items.has(BASELINE_KEY_PREFIX + "a"), false);
    assert.deepEqual(indexOf(storage), ["b", "c"]);
  });

  it("keeps the old entries when the new one fits without evicting", () => {
    const storage = memoryStorage();
    const store = createBaselineStore(storage, { maxEntries: 10, maxChars: 10 });
    store.set("a", "aaaa");
    store.set("b", "bbbb");
    assert.equal(createBaselineStore(storage).get("a"), "aaaa");
  });

  it("evicts to make room when the quota refuses the write", () => {
    // "a" (10) plus its index (5) leaves 15; "b" (18) fits only once "a" is gone.
    const storage = memoryStorage(30);
    const store = createBaselineStore(storage, { maxEntries: 10, maxChars: 1_000 });
    store.set("a", "x".repeat(10));
    store.set("b", "y".repeat(18));
    assert.equal(createBaselineStore(storage).get("b"), "y".repeat(18));
    assert.equal(storage.items.has(BASELINE_KEY_PREFIX + "a"), false);
  });

  it("drops a stale stored baseline when the newer one cannot be stored", () => {
    const storage = memoryStorage(20);
    const store = createBaselineStore(storage);
    store.set("doc", "short");
    store.set("doc", "far too long to fit in this quota at all");
    assert.equal(storage.items.has(BASELINE_KEY_PREFIX + "doc"), false);
    // This page still has the newer value; a reload re-seeds instead of resending.
    assert.equal(store.get("doc"), "far too long to fit in this quota at all");
  });

  it("leaves no unindexed entry behind when the index write is refused", () => {
    const storage = memoryStorage();
    const indexRefusing: BaselineStorage = {
      getItem: storage.getItem,
      removeItem: storage.removeItem,
      setItem: (key, value) => {
        if (key === BASELINE_INDEX_KEY) throw new Error("QuotaExceededError");
        storage.setItem(key, value);
      },
    };
    const store = createBaselineStore(indexRefusing);
    store.set("doc", "text");
    assert.equal(storage.items.has(BASELINE_KEY_PREFIX + "doc"), false);
    assert.equal(store.get("doc"), "text");
  });

  it("recovers from a corrupt index", () => {
    const storage = memoryStorage();
    storage.setItem(BASELINE_INDEX_KEY, "{not json");
    createBaselineStore(storage).set("doc", "text");
    assert.deepEqual(indexOf(storage), ["doc"]);
  });

  it("ignores an index of the wrong shape", () => {
    const storage = memoryStorage();
    storage.setItem(BASELINE_INDEX_KEY, JSON.stringify([1, 2]));
    createBaselineStore(storage).set("doc", "text");
    assert.deepEqual(indexOf(storage), ["doc"]);
  });

  it("still works for this page when storage throws", () => {
    const store = createBaselineStore(throwingStorage());
    assert.equal(store.get("doc"), null);
    store.set("doc", "text");
    assert.equal(store.get("doc"), "text");
  });

  it("works with no storage at all", () => {
    const store = createBaselineStore(null);
    store.set("doc", "text");
    assert.equal(store.get("doc"), "text");
  });
});
