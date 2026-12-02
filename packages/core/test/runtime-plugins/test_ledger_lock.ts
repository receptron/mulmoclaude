// The cross-process lock around plugin-ledger edits: one holder at a time, a busy lock refused after
// the wait (naming a dead writer's lock), no lock ever removed by anyone but its holder, and the lock
// file gone afterwards.

import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LedgerBusyError, ledgerLockPath, processIsRunning, withLedgerLock } from "../../src/runtime-plugins/ledgerLock.ts";

function ledgerIn(context: TestContext): string {
  const dir = mkdtempSync(path.join(tmpdir(), "ledger-lock-"));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "plugins", "plugins.json");
}

describe("withLedgerLock", () => {
  it("never runs two holders at once", async (context) => {
    const ledger = ledgerIn(context);
    const state = { inside: 0, most: 0, runs: 0 };
    const holder = () =>
      withLedgerLock(ledger, async () => {
        state.inside += 1;
        state.most = Math.max(state.most, state.inside);
        await new Promise((resolve) => setImmediate(resolve));
        state.inside -= 1;
        state.runs += 1;
      });
    await Promise.all([holder(), holder(), holder()]);
    assert.deepEqual({ most: state.most, runs: state.runs }, { most: 1, runs: 3 });
  });

  it("leaves a lock that no longer carries its token: after a takeover it is someone else's", async (context) => {
    const ledger = ledgerIn(context);
    await withLedgerLock(ledger, async () => {
      writeFileSync(ledgerLockPath(ledger), "another holder\n");
    });
    assert.equal(readFileSync(ledgerLockPath(ledger), "utf-8"), "another holder\n");
  });

  it("removes the lock file after the work, and after a throw", async (context) => {
    const ledger = ledgerIn(context);
    await withLedgerLock(ledger, async () => assert.equal(existsSync(ledgerLockPath(ledger)), true));
    assert.equal(existsSync(ledgerLockPath(ledger)), false);
    await assert.rejects(
      withLedgerLock(ledger, () => Promise.reject(new Error("boom"))),
      /boom/,
    );
    assert.equal(existsSync(ledgerLockPath(ledger)), false);
  });

  it("gives up with LedgerBusyError while a live holder keeps it past the wait", async (context) => {
    const ledger = ledgerIn(context);
    await withLedgerLock(ledger, async () => {
      await assert.rejects(
        withLedgerLock(ledger, () => Promise.resolve(), { waitMs: 100 }),
        LedgerBusyError,
      );
    });
  });

  it("never removes a lock it does not hold, and names a dead writer's lock in the error", async (context) => {
    const ledger = ledgerIn(context);
    await withLedgerLock(ledger, () => Promise.resolve());
    writeFileSync(ledgerLockPath(ledger), "424242 left-behind\n");
    const dead = withLedgerLock(ledger, () => Promise.resolve(), { waitMs: 100, isRunning: () => false });
    await assert.rejects(dead, (err: unknown) => err instanceof LedgerBusyError && /no longer running \(pid 424242\); remove it/.test(err.message));
    const alive = withLedgerLock(ledger, () => Promise.resolve(), { waitMs: 100, isRunning: () => true });
    await assert.rejects(alive, (err: unknown) => err instanceof LedgerBusyError && /another install or removal/.test(err.message));
    assert.equal(readFileSync(ledgerLockPath(ledger), "utf-8"), "424242 left-behind\n");
  });
});

describe("processIsRunning", () => {
  it("is true for this process and false for a pid nobody has", () => {
    assert.equal(processIsRunning(process.pid), true);
    assert.equal(processIsRunning(2 ** 22 + 12345), false);
  });
});
