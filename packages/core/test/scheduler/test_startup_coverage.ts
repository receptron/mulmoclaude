import { test } from "node:test";
import assert from "node:assert/strict";
import { isCoveredByStartup } from "../../src/scheduler/startup-coverage.ts";

const WINDOW = "2026-12-14T06:00:00.000Z";
const BEFORE = "2026-12-14T05:59:30.000Z";
const AFTER = "2026-12-14T06:00:00.500Z";

test("isCoveredByStartup: a window that began before the process started is covered", () => {
  assert.equal(isCoveredByStartup(WINDOW, AFTER, null), true);
});

test("isCoveredByStartup: a window at or after the start is not, unless start-up handled it", () => {
  assert.equal(isCoveredByStartup(WINDOW, BEFORE, null), false);
  assert.equal(isCoveredByStartup(WINDOW, WINDOW, null), false);
  assert.equal(isCoveredByStartup(WINDOW, BEFORE, WINDOW), true);
  assert.equal(isCoveredByStartup(WINDOW, BEFORE, AFTER), true);
  assert.equal(isCoveredByStartup(WINDOW, BEFORE, BEFORE), false);
});

test("isCoveredByStartup: an unparsable time never covers a window", () => {
  assert.equal(isCoveredByStartup("not a date", AFTER, AFTER), false);
  assert.equal(isCoveredByStartup(WINDOW, "not a date", null), false);
  assert.equal(isCoveredByStartup(WINDOW, "not a date", "not a date"), false);
});
