import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { excerptsWithoutDays } from "../../server/workspace/journal/excerptsWithoutDays.js";

const DAY_ONE = "2026-04-01";
const DAY_TWO = "2026-04-02";

const sessions = (): Map<string, Map<string, string>> =>
  new Map([
    [
      "a",
      new Map([
        [DAY_ONE, "a1"],
        [DAY_TWO, "a2"],
      ]),
    ],
    ["b", new Map([[DAY_ONE, "b1"]])],
  ]);

describe("excerptsWithoutDays", () => {
  it("keeps everything when no day is dropped", () => {
    assert.deepEqual(excerptsWithoutDays(sessions(), new Set()), sessions());
  });

  it("drops the given days, and a session left with none", () => {
    const kept = excerptsWithoutDays(sessions(), new Set([DAY_ONE]));
    assert.deepEqual([...kept.keys()], ["a"]);
    assert.deepEqual([...(kept.get("a") ?? new Map())], [[DAY_TWO, "a2"]]);
  });

  it("is empty when every day is dropped, or there is nothing", () => {
    assert.equal(excerptsWithoutDays(sessions(), new Set([DAY_ONE, DAY_TWO])).size, 0);
    assert.equal(excerptsWithoutDays(new Map(), new Set([DAY_ONE])).size, 0);
  });

  it("leaves what it was given unchanged", () => {
    const given = sessions();
    excerptsWithoutDays(given, new Set([DAY_ONE]));
    assert.deepEqual(given, sessions());
  });
});
