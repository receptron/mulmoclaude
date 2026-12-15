// Importing _setup wires the feeds host that writeFeedState writes through.
import "./_setup.ts";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { readFeedState, type FeedState } from "../../src/feeds/server/index.ts";
import { updateFeedState, type StateTarget } from "../../src/feeds/server/state.ts";
import { makeTempDir } from "../helpers/tempDir.js";

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

// A queue that never lets an update run would otherwise hang the file instead of failing it.
const TEST_TIMEOUT_MS = 10_000;

const target = (slug: string): StateTarget => ({ slug, source: "user" });
const countFailure = (state: FeedState): FeedState => ({ ...state, consecutiveFailures: state.consecutiveFailures + 1 });

describe("updateFeedState", () => {
  it("runs updates to one collection one at a time, in the order they were asked for", { timeout: TEST_TIMEOUT_MS }, async () => {
    const root = makeTempDir("feed-state-");
    const gate = deferred();
    const seen: number[] = [];
    const first = updateFeedState(root, target("a"), async (state) => {
      await gate.promise;
      seen.push(state.consecutiveFailures);
      return countFailure(state);
    });
    const second = updateFeedState(root, target("a"), (state) => {
      seen.push(state.consecutiveFailures);
      return countFailure(state);
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual(seen, [], "the second update waits for the first");
    gate.resolve();
    await Promise.all([first, second]);
    assert.deepEqual(seen, [0, 1], "the second reads what the first wrote");
    assert.equal((await readFeedState(root, target("a"))).consecutiveFailures, 2);
  });

  it("does not hold one collection's update behind another's", { timeout: TEST_TIMEOUT_MS }, async () => {
    const root = makeTempDir("feed-state-");
    const gate = deferred();
    const blocked = updateFeedState(root, target("a"), async (state) => {
      await gate.promise;
      return state;
    });
    await updateFeedState(root, target("b"), countFailure);
    assert.equal((await readFeedState(root, target("b"))).consecutiveFailures, 1);
    gate.resolve();
    await blocked;
  });

  it("rejects with a failed update's error, writes nothing for it, and runs the next one", { timeout: TEST_TIMEOUT_MS }, async () => {
    const root = makeTempDir("feed-state-");
    const failing = updateFeedState(root, target("a"), () => {
      throw new Error("update failed");
    });
    const next = updateFeedState(root, target("a"), countFailure);
    await assert.rejects(failing, /update failed/);
    await next;
    assert.equal((await readFeedState(root, target("a"))).consecutiveFailures, 1);
  });

  it("runs an update asked for after the queue has emptied", { timeout: TEST_TIMEOUT_MS }, async () => {
    const root = makeTempDir("feed-state-");
    await updateFeedState(root, target("a"), countFailure);
    await updateFeedState(root, target("a"), countFailure);
    assert.equal((await readFeedState(root, target("a"))).consecutiveFailures, 2);
  });
});
