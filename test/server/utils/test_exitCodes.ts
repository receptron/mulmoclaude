import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { constants } from "node:os";
import { exitCodeOf } from "../../../server/utils/exit-codes.mjs";

const SIGNALS = { SIGINT: 2, SIGKILL: 9, SIGSEGV: 11, SIGTERM: 15 };

describe("exitCodeOf", () => {
  it("passes an exit code through, including 0 and a needs-user-action code", () => {
    assert.equal(exitCodeOf(0, null, SIGNALS), 0);
    assert.equal(exitCodeOf(78, null, SIGNALS), 78);
    assert.equal(exitCodeOf(1, null, SIGNALS), 1);
  });

  it("maps a signal death to 128 + the signal number", () => {
    assert.equal(exitCodeOf(null, "SIGKILL", SIGNALS), 137);
    assert.equal(exitCodeOf(null, "SIGSEGV", SIGNALS), 139);
    assert.equal(exitCodeOf(null, "SIGTERM", SIGNALS), 143);
  });

  it("prefers the code when both are present", () => {
    assert.equal(exitCodeOf(3, "SIGTERM", SIGNALS), 3);
  });

  it("falls back to 1 when neither a code nor a known signal is given", () => {
    assert.equal(exitCodeOf(null, null, SIGNALS), 1);
    assert.equal(exitCodeOf(null, "SIGNOTREAL", SIGNALS), 1);
    assert.equal(exitCodeOf(null, "", SIGNALS), 1);
  });

  it("agrees with the platform's own signal table", () => {
    assert.equal(exitCodeOf(null, "SIGKILL", constants.signals), 128 + constants.signals.SIGKILL);
  });
});
