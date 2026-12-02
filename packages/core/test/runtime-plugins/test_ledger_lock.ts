// The cross-process lock around plugin-ledger edits: one holder at a time, a dead holder's lock
// removed once stale, a busy lock refused after the wait, and the lock file gone afterwards.

import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LedgerBusyError, ledgerLockPath, withLedgerLock } from "../../src/runtime-plugins/ledgerLock.ts";

const SECOND_MS = 1000;

function ledgerIn(context: TestContext): string {
  const dir = mkdtempSync(path.join(tmpdir(), "ledger-lock-"));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "plugins", "plugins.json");
}

describe("withLedgerLock", () => {
  it("runs one holder at a time, in turn", async (context) => {
    const ledger = ledgerIn(context);
    const events: string[] = [];
    const holder = (label: string) =>
      withLedgerLock(ledger, async () => {
        events.push(`${label} in`);
        await new Promise((resolve) => setTimeout(resolve, 30));
        events.push(`${label} out`);
      });
    await Promise.all([holder("a"), holder("b")]);
    assert.deepEqual(events, ["a in", "a out", "b in", "b out"]);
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

  it("takes over a lock a dead writer left behind once it is stale", async (context) => {
    const ledger = ledgerIn(context);
    await withLedgerLock(ledger, () => Promise.resolve());
    writeFileSync(ledgerLockPath(ledger), "12345\n");
    const old = new Date(Date.now() - 60 * SECOND_MS);
    utimesSync(ledgerLockPath(ledger), old, old);
    const ran = await withLedgerLock(ledger, () => Promise.resolve("ran"), { waitMs: 500 });
    assert.equal(ran, "ran");
  });
});
