import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { LoadedPage } from "../../../src/plugins/wiki/loadedPage.js";
import { createTaskSaveQueue, type SaveResult } from "../../../src/plugins/wiki/taskSaveQueue.js";

// A controllable persist: each call parks on a promise the test resolves by
// hand, so ordering and mid-flight state changes are deterministic.
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const ok: SaveResult = { ok: true, status: 200, error: "" };
const httpFail: SaveResult = { ok: false, status: 500, error: "boom" };
const netFail: SaveResult = { ok: false, status: 0, error: "offline" };

const PAGE_A: LoadedPage = { pageName: "page-a", fileText: "a" };
const PAGE_B: LoadedPage = { pageName: "page-b", fileText: "b" };

interface Harness {
  loaded: LoadedPage;
  /** Runs during a refresh, to load the page again as the view does. */
  onRefresh: () => unknown;
  persistCalls: { pageName: string; content: string }[];
  refreshCalls: number;
  errors: string[];
  successes: number;
}

/** Decide each persist call's outcome by its 0-based call index. May return a
 *  pending promise (to hold a save mid-flight) or throw (to simulate a reject). */
type PersistScript = (pageName: string, content: string, callIndex: number) => SaveResult | Promise<SaveResult>;

// Build a queue wired to a fresh harness. The harness records every side
// effect (persist calls, refreshes, errors, successes) so tests can assert on
// them; only the persist OUTCOME differs per test, supplied via `script`.
function makeQueueHarness(script: PersistScript): { queue: ReturnType<typeof createTaskSaveQueue>; harness: Harness } {
  const harness: Harness = { loaded: PAGE_A, onRefresh: () => undefined, persistCalls: [], refreshCalls: 0, errors: [], successes: 0 };
  let callIndex = 0;
  const queue = createTaskSaveQueue({
    persist: async ({ pageName }, content) => {
      harness.persistCalls.push({ pageName, content });
      return script(pageName, content, callIndex++);
    },
    refresh: async () => {
      harness.refreshCalls += 1;
      await harness.onRefresh();
    },
    isLoaded: (page) => page === harness.loaded,
    onError: (msg) => harness.errors.push(msg),
    onSuccess: () => {
      harness.successes += 1;
    },
  });
  return { queue, harness };
}

// Convenience over makeQueueHarness: persist resolves immediately with a
// scripted sequence of results (falling back to `ok` once exhausted).
const immediateHarness = (results: SaveResult[]): ReturnType<typeof makeQueueHarness> => makeQueueHarness((_pageName, _content, index) => results[index] ?? ok);

// Let the microtask chain drain.
const flush = () => new Promise((resolveFn) => setTimeout(resolveFn, 0));

const contents = (harness: Harness): string[] => harness.persistCalls.map((rec) => rec.content);

describe("createTaskSaveQueue — happy path", () => {
  it("persists a queued save and clears the error", async () => {
    const { queue, harness } = immediateHarness([ok]);
    queue.queueSave(PAGE_A, "c1");
    await flush();
    assert.deepEqual(harness.persistCalls, [{ pageName: "page-a", content: "c1" }]);
    assert.equal(harness.successes, 1);
    assert.equal(harness.errors.length, 0);
  });

  it("serialises multiple clicks in order", async () => {
    const { queue, harness } = immediateHarness([ok, ok, ok]);
    queue.queueSave(PAGE_A, "c1");
    queue.queueSave(PAGE_A, "c2");
    queue.queueSave(PAGE_A, "c3");
    await flush();
    assert.deepEqual(contents(harness), ["c1", "c2", "c3"]);
  });
});

describe("createTaskSaveQueue — page switch", () => {
  it("drops a save whose page is no longer current before the request", async () => {
    const { queue, harness } = immediateHarness([ok]);
    harness.loaded = PAGE_B; // user navigated away before the queued save ran
    queue.queueSave(PAGE_A, "c1");
    await flush();
    assert.equal(harness.persistCalls.length, 0, "must not persist page-a's snapshot while on page-b");
  });

  it("drops the result when the page changes DURING the request", async () => {
    const gate = deferred<SaveResult>();
    const { queue, harness } = makeQueueHarness(() => gate.promise);
    queue.queueSave(PAGE_A, "c1");
    await flush();
    assert.equal(harness.persistCalls.length, 1);
    harness.loaded = PAGE_B; // navigated away while the request is in flight
    gate.resolve(ok);
    await flush();
    // The success callback must NOT fire — the result is for a page we left.
    assert.equal(harness.successes, 0);
  });
});

describe("createTaskSaveQueue — failure and reload", () => {
  it("surfaces an HTTP failure, refreshes, and clears success", async () => {
    const { queue, harness } = immediateHarness([httpFail]);
    queue.queueSave(PAGE_A, "c1");
    await flush();
    assert.equal(harness.errors.length, 1);
    const [firstError] = harness.errors;
    assert.ok(firstError);
    assert.match(firstError, /Wiki save failed \(500\)/);
    assert.equal(harness.refreshCalls, 1);
    assert.equal(harness.successes, 0);
  });

  it("formats a network failure (status 0) without an HTTP code", async () => {
    const { queue, harness } = immediateHarness([netFail]);
    queue.queueSave(PAGE_A, "c1");
    await flush();
    assert.equal(harness.errors[0], "offline");
  });

  // The core #775 invariant: the reload after a failure discards the state the
  // waiting saves were made from, so they must not reach the server.
  it("abandons the saves waiting behind a failure once the page is loaded again", async () => {
    const firstGate = deferred<SaveResult>();
    const { queue, harness } = makeQueueHarness((_pageName, _content, index) => (index === 0 ? firstGate.promise : ok));
    harness.onRefresh = () => {
      harness.loaded = { ...PAGE_A };
    };
    queue.queueSave(PAGE_A, "c1");
    queue.queueSave(PAGE_A, "c2");
    await flush();
    assert.equal(harness.persistCalls.length, 1, "second save waits behind the first");
    firstGate.resolve(httpFail);
    await flush();
    assert.deepEqual(contents(harness), ["c1"], "the stale c2 save must not reach the server");
  });

  it("still sends the waiting save when the reload failed too, since its text is on screen", async () => {
    const { queue, harness } = immediateHarness([httpFail, ok]);
    queue.queueSave(PAGE_A, "c1");
    queue.queueSave(PAGE_A, "c2");
    await flush();
    assert.deepEqual(contents(harness), ["c1", "c2"]);
    assert.equal(harness.successes, 1);
  });

  it("sends a save of the next page after a failure on the previous one", async () => {
    const reload = deferred<undefined>();
    const { queue, harness } = immediateHarness([httpFail, ok]);
    harness.onRefresh = () => reload.promise;
    queue.queueSave(PAGE_A, "a1");
    await flush();
    harness.loaded = PAGE_B;
    queue.queueSave(PAGE_B, "b1");
    reload.resolve(undefined);
    await flush();
    assert.deepEqual(harness.persistCalls, [
      { pageName: "page-a", content: "a1" },
      { pageName: "page-b", content: "b1" },
    ]);
  });
});

describe("createTaskSaveQueue — self-healing chain", () => {
  it("keeps accepting clicks after a persist throws", async () => {
    const { queue, harness } = makeQueueHarness((_pageName, _content, index) => {
      if (index === 0) throw new Error("network exploded");
      return ok;
    });
    queue.queueSave(PAGE_A, "c1"); // throws
    await flush();
    queue.queueSave(PAGE_A, "c2"); // must still run despite the prior rejection
    await flush();
    assert.deepEqual(contents(harness), ["c1", "c2"]);
    assert.equal(harness.successes, 1);
  });

  // Regression (CodeRabbit): a persist that REJECTS (throws) must be reported
  // via onError + refresh — like an HTTP failure — not swallowed silently.
  it("reports a rejected persist as a failure instead of dropping it", async () => {
    const { queue, harness } = makeQueueHarness((_pageName, _content, index) => {
      if (index === 0) return Promise.reject(new Error("network exploded"));
      return ok;
    });
    queue.queueSave(PAGE_A, "c1"); // rejects
    await flush();
    assert.equal(harness.errors.length, 1, "the rejection must surface via onError, not be swallowed");
    assert.equal(harness.errors[0], "network exploded");
    assert.equal(harness.refreshCalls, 1, "a rejected save refreshes canonical state like any failure");
    assert.equal(harness.successes, 0);
    queue.queueSave(PAGE_A, "c2"); // later save still runs (chain not poisoned)
    await flush();
    assert.deepEqual(contents(harness), ["c1", "c2"]);
    assert.equal(harness.successes, 1);
  });
});

describe("createTaskSaveQueue — the text the file is expected to hold", () => {
  const basesOf = async (results: SaveResult[]): Promise<string[]> => {
    const page: LoadedPage = { pageName: "page-a", fileText: "loaded" };
    const bases: string[] = [];
    const queue = createTaskSaveQueue({
      persist: async ({ fileText }) => {
        bases.push(fileText);
        return results[bases.length - 1] ?? ok;
      },
      refresh: async () => undefined,
      isLoaded: () => true,
      onError: () => undefined,
      onSuccess: () => undefined,
    });
    queue.queueSave(page, "c1");
    queue.queueSave(page, "c2");
    await flush();
    return bases;
  };

  it("is the server's text after a save, not the text that was sent", async () => {
    assert.deepEqual(await basesOf([{ ...ok, fileText: "stamped c1" }]), ["loaded", "stamped c1"]);
  });

  it("stays the same after a failed save", async () => {
    assert.deepEqual(await basesOf([httpFail]), ["loaded", "loaded"]);
  });
});
