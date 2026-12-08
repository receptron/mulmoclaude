import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BASELINE_INDEX_KEY, BASELINE_KEY_PREFIX, createBaselineStore, touchIndex, type BaselineStorage } from "../src/plugins/markdown/chatBaseline.ts";

function memoryStorage(): BaselineStorage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

function throwingStorage(): BaselineStorage {
  const fail = (): never => {
    throw new Error("QuotaExceededError");
  };
  return { getItem: fail, setItem: fail, removeItem: fail };
}

describe("touchIndex", () => {
  it("appends a new key as the newest", () => {
    assert.deepEqual(touchIndex(["a", "b"], "c", 5), { index: ["a", "b", "c"], evicted: [] });
  });

  it("moves an existing key to the end instead of duplicating it", () => {
    assert.deepEqual(touchIndex(["a", "b", "c"], "a", 5), { index: ["b", "c", "a"], evicted: [] });
  });

  it("evicts the oldest past the limit", () => {
    assert.deepEqual(touchIndex(["a", "b", "c"], "d", 3), { index: ["b", "c", "d"], evicted: ["a"] });
  });

  it("evicts several when the index is already over the limit", () => {
    assert.deepEqual(touchIndex(["a", "b", "c", "d"], "e", 2), { index: ["d", "e"], evicted: ["a", "b", "c"] });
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

  it("drops the oldest document's text from storage past the limit", () => {
    const storage = memoryStorage();
    const store = createBaselineStore(storage, 2);
    store.set("a", "A");
    store.set("b", "B");
    store.set("c", "C");
    assert.equal(storage.items.has(BASELINE_KEY_PREFIX + "a"), false);
    assert.equal(createBaselineStore(storage).get("c"), "C");
    assert.deepEqual(JSON.parse(storage.items.get(BASELINE_INDEX_KEY) ?? ""), ["b", "c"]);
  });

  it("recovers from a corrupt index", () => {
    const storage = memoryStorage();
    storage.setItem(BASELINE_INDEX_KEY, "{not json");
    createBaselineStore(storage).set("doc", "text");
    assert.deepEqual(JSON.parse(storage.items.get(BASELINE_INDEX_KEY) ?? ""), ["doc"]);
  });

  it("ignores an index of the wrong shape", () => {
    const storage = memoryStorage();
    storage.setItem(BASELINE_INDEX_KEY, JSON.stringify([1, 2]));
    createBaselineStore(storage).set("doc", "text");
    assert.deepEqual(JSON.parse(storage.items.get(BASELINE_INDEX_KEY) ?? ""), ["doc"]);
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
