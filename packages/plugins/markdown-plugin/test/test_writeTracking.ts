import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createOwnWrites } from "../src/plugins/markdown/ownWrites";
import { createWriteTracking } from "../src/plugins/markdown/writeTracking";

function setup() {
  const ownWrites = createOwnWrites();
  const inFlight = { value: 0 };
  const tracking = createWriteTracking(ownWrites, inFlight);
  const startWrite = (text: string) => {
    const write = ownWrites.record(text);
    const finish = tracking.beginWrite();
    return {
      land: () => {
        write.settle();
        finish();
      },
      fail: () => {
        write.forget();
        finish();
      },
    };
  };
  return { ownWrites, inFlight, tracking, startWrite };
}

describe("judgeRead", () => {
  it("reports a failed read as unreadable", () => {
    const { tracking } = setup();
    assert.equal(tracking.judgeRead(tracking.beginRead(), null), "unreadable");
  });

  it("recognises a text we wrote", () => {
    const { tracking, startWrite } = setup();
    startWrite("mine").land();
    assert.equal(tracking.judgeRead(tracking.beginRead(), "mine"), "own");
  });

  it("calls a foreign text remote when nothing of ours is in flight", () => {
    const { tracking, startWrite } = setup();
    startWrite("mine").land();
    assert.equal(tracking.judgeRead(tracking.beginRead(), "theirs"), "remote");
  });

  it("prefers our own text over waiting for writes in flight, and arms no recheck", () => {
    const { tracking, startWrite } = setup();
    startWrite("first").land();
    const second = startWrite("second");
    assert.equal(tracking.judgeRead(tracking.beginRead(), "first"), "own");
    second.land();
    assert.equal(tracking.takeRecheck(), false);
  });

  it("waits for a write in flight before calling a foreign text remote", () => {
    const { tracking, startWrite } = setup();
    const pending = startWrite("mine");
    assert.equal(tracking.judgeRead(tracking.beginRead(), "theirs"), "awaitWrites");
    assert.equal(tracking.takeRecheck(), false, "not while the write is in flight");
    pending.land();
    assert.equal(tracking.takeRecheck(), true);
    assert.equal(tracking.takeRecheck(), false, "a recheck fires once");
  });

  it("rereads when one of our writes landed during the read", () => {
    const { tracking, startWrite } = setup();
    const pending = startWrite("mine");
    const start = tracking.beginRead();
    pending.land();
    assert.equal(tracking.judgeRead(start, "older"), "reread");
  });

  it("counts a failed write as finished", () => {
    const { tracking, inFlight, startWrite } = setup();
    const pending = startWrite("mine");
    const start = tracking.beginRead();
    pending.fail();
    assert.equal(inFlight.value, 0);
    assert.equal(tracking.judgeRead(start, "older"), "reread");
  });
});

describe("switchDocument", () => {
  it("drops a read started on the previous document", () => {
    const { tracking } = setup();
    const start = tracking.beginRead();
    tracking.switchDocument();
    assert.equal(tracking.judgeRead(start, "theirs"), "superseded");
    assert.equal(tracking.judgeRead(start, null), "superseded");
  });

  it("resets the in-flight count, and an old write finishing later leaves the new count alone", () => {
    const { tracking, inFlight, startWrite } = setup();
    const old = startWrite("old doc");
    tracking.switchDocument();
    assert.equal(inFlight.value, 0);
    const current = startWrite("new doc");
    const start = tracking.beginRead();
    old.land();
    assert.equal(inFlight.value, 1, "only the new document's write is in flight");
    assert.equal(tracking.judgeRead(start, "theirs"), "awaitWrites", "the old write's landing is not a reason to reread");
    current.land();
    assert.equal(inFlight.value, 0);
  });

  it("disarms a recheck the previous document was waiting on", () => {
    const { tracking, startWrite } = setup();
    startWrite("old doc");
    assert.equal(tracking.judgeRead(tracking.beginRead(), "theirs"), "awaitWrites");
    tracking.switchDocument();
    assert.equal(tracking.takeRecheck(), false);
  });

  it("forgets the previous document's writes", () => {
    const { tracking, startWrite } = setup();
    startWrite("same text").land();
    tracking.switchDocument();
    assert.equal(tracking.judgeRead(tracking.beginRead(), "same text"), "remote");
  });
});

// Seeded so a failure names the sequence that produced it.
function seededRandom(seed: number): () => number {
  const MULTIPLIER = 1664525;
  const INCREMENT = 1013904223;
  const MODULUS = 2 ** 32;
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, MULTIPLIER) + INCREMENT) >>> 0;
    return state / MODULUS;
  };
}

describe("in-flight count over generated sequences", () => {
  const SEQUENCES = 500;
  const STEPS = 40;
  const SWITCH_CHANCE = 0.1;
  const START_CHANCE = 0.5;
  const LAND_CHANCE = 0.5;

  it("always equals the writes begun since the last switch and not yet finished", () => {
    Array.from({ length: SEQUENCES }, (_, seed) => seed + 1).forEach((seed) => {
      const random = seededRandom(seed);
      const { tracking, inFlight, startWrite } = setup();
      const pending: { finish: () => void; current: boolean }[] = [];
      Array.from({ length: STEPS }).forEach(() => {
        const roll = random();
        if (roll < SWITCH_CHANCE) {
          tracking.switchDocument();
          pending.forEach((write) => (write.current = false));
        } else if (roll < SWITCH_CHANCE + START_CHANCE || pending.length === 0) {
          const write = startWrite(String(roll));
          pending.push({ finish: random() < LAND_CHANCE ? write.land : write.fail, current: true });
        } else {
          const [write] = pending.splice(Math.floor(random() * pending.length), 1);
          write?.finish();
        }
        const expected = pending.filter((write) => write.current).length;
        assert.equal(inFlight.value, expected, `seed ${seed}`);
      });
    });
  });
});
