import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createWriteQueue, documentKeyOf } from "../src/plugins/markdown/writeQueue.ts";

const SLOW_WRITE_MS = 20;
const tick = (delayMs: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, delayMs));

describe("createWriteQueue", () => {
  it("runs writes in the order they were queued, even when the first is slower", async () => {
    const queue = createWriteQueue();
    const order: string[] = [];
    const first = queue.enqueue(
      async () => {
        await tick(SLOW_WRITE_MS);
        order.push("first");
        return true;
      },
      () => true,
    );
    const second = queue.enqueue(
      async () => {
        order.push("second");
        return true;
      },
      () => true,
    );
    assert.deepEqual(await Promise.all([first, second]), [true, true]);
    assert.deepEqual(order, ["first", "second"]);
  });

  it("does not start a write until the one before it has finished", async () => {
    const queue = createWriteQueue();
    let inFlight = 0;
    let maxInFlight = 0;
    const write = async (): Promise<boolean> => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await tick(SLOW_WRITE_MS);
      inFlight -= 1;
      return true;
    };
    await Promise.all([queue.enqueue(write, () => true), queue.enqueue(write, () => true), queue.enqueue(write, () => true)]);
    assert.equal(maxInFlight, 1);
  });

  it("asks whether a write is still wanted when its turn comes, not when it is queued", async () => {
    const queue = createWriteQueue();
    let wanted = true;
    const ran: string[] = [];
    const first = queue.enqueue(
      async () => {
        await tick(SLOW_WRITE_MS);
        wanted = false;
        return true;
      },
      () => true,
    );
    const second = queue.enqueue(
      async () => {
        ran.push("second");
        return true;
      },
      () => wanted,
    );
    assert.equal(await first, true);
    assert.equal(await second, false);
    assert.deepEqual(ran, []);
  });

  it("keeps going after a write rejects; only that caller sees the rejection", async () => {
    const queue = createWriteQueue();
    const failing = queue.enqueue(
      () => Promise.reject(new Error("disk full")),
      () => true,
    );
    const next = queue.enqueue(
      async () => true,
      () => true,
    );
    await assert.rejects(failing, /disk full/);
    assert.equal(await next, true);
  });
});

describe("documentKeyOf", () => {
  it("tells two inline documents apart by their result", () => {
    assert.notEqual(documentKeyOf("result-a", null), documentKeyOf("result-b", null));
  });

  it("is stable for the same result and path", () => {
    assert.equal(documentKeyOf("result-a", "docs/a.md"), documentKeyOf("result-a", "docs/a.md"));
  });

  it("tells the same result apart from itself on a different path", () => {
    assert.notEqual(documentKeyOf("result-a", "docs/a.md"), documentKeyOf("result-a", "docs/b.md"));
  });

  it("does not confuse a missing uuid or path with the literal text", () => {
    assert.notEqual(documentKeyOf(undefined, null), documentKeyOf("null", "null"));
    assert.notEqual(documentKeyOf(undefined, "x"), documentKeyOf("x", null));
  });
});
