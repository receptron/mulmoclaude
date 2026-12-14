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

  it("accepts every field in each form it may take", () => {
    const full = {
      taskId: "a",
      lastRunAt: "2026-12-14T00:00:00.000Z",
      lastRunResult: "error",
      lastRunDurationMs: 12,
      lastErrorMessage: "boom",
      consecutiveFailures: 2,
      totalRuns: 9,
      nextScheduledAt: "2026-12-15T00:00:00.000Z",
    };
    const nulls = { lastRunAt: null, lastRunResult: null, lastRunDurationMs: null, lastErrorMessage: null, nextScheduledAt: null };
    const states = parseStateFile(JSON.stringify({ a: full, b: nulls, c: { lastRunResult: "skipped" }, d: { lastRunResult: "success" } }), FILE);
    assert.deepEqual(states.get("a"), full);
    assert.deepEqual(states.get("b"), { ...emptyState("b"), ...nulls });
    assert.equal(states.get("c")?.lastRunResult, "skipped");
    assert.equal(states.get("d")?.lastRunResult, "success");
  });

  it("keeps a field it does not know as written", () => {
    const states = parseStateFile(JSON.stringify({ a: { totalRuns: 1, hostNote: "x" } }), FILE);
    assert.deepEqual(states.get("a"), { ...emptyState("a"), totalRuns: 1, hostNote: "x" });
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
    ["an infinite totalRuns", '{"a": {"totalRuns": 1e400}}', /malformed entry for "a"/],
    ["a string consecutiveFailures", JSON.stringify({ a: { consecutiveFailures: "2" } }), /malformed entry for "a"/],
    ["a null consecutiveFailures", JSON.stringify({ a: { consecutiveFailures: null } }), /malformed entry for "a"/],
    ["a boolean lastRunAt", JSON.stringify({ a: { lastRunAt: true } }), /malformed entry for "a"/],
    ["a lastRunAt that is not a date", JSON.stringify({ a: { lastRunAt: "oops" } }), /malformed entry for "a"/],
    ["an empty lastRunAt", JSON.stringify({ a: { lastRunAt: "" } }), /malformed entry for "a"/],
    ["a numeric nextScheduledAt", JSON.stringify({ a: { nextScheduledAt: 0 } }), /malformed entry for "a"/],
    ["an unknown lastRunResult", JSON.stringify({ a: { lastRunResult: "ok" } }), /malformed entry for "a"/],
    ["a string lastRunDurationMs", JSON.stringify({ a: { lastRunDurationMs: "5" } }), /malformed entry for "a"/],
    ["an object lastErrorMessage", JSON.stringify({ a: { lastErrorMessage: {} } }), /malformed entry for "a"/],
  ];
  refused.forEach(([name, raw, message]) =>
    it(`refuses ${name}`, () => {
      assert.throws(() => parseStateFile(raw, FILE), message);
    }),
  );

  it("keeps the file's content out of the message, and the parser's error in cause", () => {
    assert.throws(
      () => parseStateFile("SECRET_TOKEN_EXAMPLE", FILE),
      (err: unknown) => err instanceof Error && !String(err).includes("SECRET_TOKEN") && err.cause instanceof SyntaxError,
    );
  });

  it("names the file it refused", () => {
    assert.throws(
      () => parseStateFile("nope", FILE),
      (err: unknown) => err instanceof Error && err.message.includes(FILE),
    );
  });
});
