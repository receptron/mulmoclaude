// _setup wires the feeds host that writeFeedState writes through, and can hold those writes.
import { raceAgainstHeldWrite } from "./_setup.ts";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

import { readFeedState, type FeedState } from "../../src/feeds/server/index.ts";
import { updateFeedState, type StateTarget } from "../../src/feeds/server/state.ts";
import { ingestStatePath } from "../../src/feeds/paths.ts";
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
  it("runs updates to one collection one at a time, each reading what the previous one wrote", { timeout: TEST_TIMEOUT_MS }, async () => {
    const root = makeTempDir("feed-state-");
    const seen: number[] = [];
    const recordAndCount = (state: FeedState): FeedState => {
      seen.push(state.consecutiveFailures);
      return countFailure(state);
    };
    await raceAgainstHeldWrite(
      () => updateFeedState(root, target("a"), recordAndCount),
      () => updateFeedState(root, target("a"), recordAndCount),
    );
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

  it("does not hold a collection behind a same-named one in another workspace", { timeout: TEST_TIMEOUT_MS }, async () => {
    const [first, second] = [makeTempDir("feed-state-"), makeTempDir("feed-state-")];
    const gate = deferred();
    const blocked = updateFeedState(first, target("a"), async (state) => {
      await gate.promise;
      return state;
    });
    await updateFeedState(second, target("a"), countFailure);
    assert.equal((await readFeedState(second, target("a"))).consecutiveFailures, 1);
    gate.resolve();
    await blocked;
  });

  it("rejects with a failed update's error, writes nothing for it, and runs the next one", { timeout: TEST_TIMEOUT_MS }, async () => {
    const root = makeTempDir("feed-state-");
    await assert.rejects(
      updateFeedState(root, target("a"), () => {
        throw new Error("update failed");
      }),
      /update failed/,
    );
    assert.equal(existsSync(ingestStatePath("a", root)), false, "nothing was written for the failed update");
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
