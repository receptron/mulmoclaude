import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseStateFile } from "../src/state-parse.ts";
import { emptyState } from "../src/types.ts";

const FILE = "/ws/config/scheduler/state.json";

describe("parseStateFile — what it reads", () => {
  it("reads an empty object as no tasks", () => {
    assert.equal(parseStateFile("{}", FILE).size, 0);
  });

  it("fills the fields an entry leaves out from an empty state", () => {
    const states = parseStateFile(JSON.stringify({ "system.saved": { totalRuns: 42 } }), FILE);
    assert.deepEqual(states.get("system.saved"), { ...emptyState("system.saved"), totalRuns: 42 });
  });

  it("keeps every entry when all are well formed", () => {
    const raw = JSON.stringify({ a: { taskId: "a", totalRuns: 1 }, b: {}, c: { lastRunAt: "2026-12-14T00:00:00.000Z" } });
    assert.deepEqual([...parseStateFile(raw, FILE).keys()], ["a", "b", "c"]);
  });
});

describe("parseStateFile — what it refuses", () => {
  const refused: [string, string, RegExp][] = [
    ["empty text", "", /is not valid JSON/],
    ["truncated JSON", '{"a": {"totalRuns": 4', /is not valid JSON/],
    ["plain text", "not json", /is not valid JSON/],
    ["null", "null", /is not a JSON object/],
    ["an array", "[]", /is not a JSON object/],
    ["a number", "42", /is not a JSON object/],
    ["a string", '"state"', /is not a JSON object/],
    ["an entry that is a string", JSON.stringify({ a: "x" }), /malformed entry for "a"/],
    ["an entry that is an array", JSON.stringify({ a: [] }), /malformed entry for "a"/],
    ["an entry that is null", JSON.stringify({ a: null }), /malformed entry for "a"/],
    ["a non-string taskId", JSON.stringify({ a: { taskId: 7 } }), /malformed entry for "a"/],
    ["a non-number totalRuns", JSON.stringify({ a: { totalRuns: "3" } }), /malformed entry for "a"/],
    ["one bad entry among good ones", JSON.stringify({ good: { totalRuns: 1 }, bad: 5 }), /malformed entry for "bad"/],
  ];
  refused.forEach(([name, raw, message]) =>
    it(`refuses ${name}`, () => {
      assert.throws(() => parseStateFile(raw, FILE), message);
    }),
  );

  it("names the file it refused", () => {
    assert.throws(
      () => parseStateFile("nope", FILE),
      (err: unknown) => err instanceof Error && err.message.includes(FILE),
    );
  });
});
