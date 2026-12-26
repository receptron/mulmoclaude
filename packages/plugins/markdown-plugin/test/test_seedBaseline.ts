import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createBaselineStore, type BaselineStorage, type BaselineStore } from "../src/plugins/markdown/chatBaseline.js";
import { seedBaseline } from "../src/plugins/markdown/seedBaseline.js";

const KEY = "card\u0000docs/a.md";

function memoryStorage(): { entries: Map<string, string>; storage: BaselineStorage } {
  const entries = new Map<string, string>();
  return {
    entries,
    storage: {
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => void entries.set(key, value),
      removeItem: (key) => void entries.delete(key),
    },
  };
}

function storeHolding(text: string | null): { entries: Map<string, string>; store: BaselineStore } {
  const { entries, storage } = memoryStorage();
  const store = createBaselineStore(storage);
  if (text !== null) store.set(KEY, text);
  return { entries, store };
}

describe("seedBaseline", () => {
  it("stores nothing, on the page or in the browser, when the host has no Chat button", () => {
    [false, true].forEach((adopt) => {
      const { entries, store } = storeHolding(null);
      assert.equal(seedBaseline(store, { key: KEY, text: "secret", adopt, canChat: false }), null);
      assert.equal(entries.size, 0);
      assert.equal(store.get(KEY), null);
    });
  });

  it("starts from the loaded text when none is stored", () => {
    const { store } = storeHolding(null);
    assert.deepEqual(seedBaseline(store, { key: KEY, text: "loaded", adopt: false, canChat: true }), { key: KEY, text: "loaded" });
    assert.equal(store.get(KEY), "loaded");
  });

  it("starts from an empty document too", () => {
    const { store } = storeHolding(null);
    assert.deepEqual(seedBaseline(store, { key: KEY, text: "", adopt: false, canChat: true }), { key: KEY, text: "" });
    assert.equal(store.get(KEY), "");
  });

  it("keeps a stored baseline, an empty one included", () => {
    ["seen", ""].forEach((seen) => {
      const { store } = storeHolding(seen);
      assert.deepEqual(seedBaseline(store, { key: KEY, text: "edited", adopt: false, canChat: true }), { key: KEY, text: seen });
      assert.equal(store.get(KEY), seen);
    });
  });

  it("replaces a stored baseline when told to adopt the loaded text", () => {
    const { store } = storeHolding("seen");
    assert.deepEqual(seedBaseline(store, { key: KEY, text: "agent's version", adopt: true, canChat: true }), { key: KEY, text: "agent's version" });
    assert.equal(store.get(KEY), "agent's version");
  });
});
