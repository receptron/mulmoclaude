// When the installed-plugin ledger is read again (#3703): after a quiet moment, one at a time, and
// once more when a change arrives during a read. Driven with fake timers.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createReloadScheduler, isLedgerRelevant } from "../../server/plugins/ledgerReloadScheduler.ts";

interface FakeTimers {
  setTimer: (run: () => void, delayMs: number) => number;
  clearTimer: (timer: number) => void;
  fire: () => void;
  pending: () => number;
}

function fakeTimers(): FakeTimers {
  const timers = new Map<number, () => void>();
  const next = { id: 0 };
  return {
    setTimer: (run) => {
      next.id += 1;
      timers.set(next.id, run);
      return next.id;
    },
    clearTimer: (timer) => {
      timers.delete(timer);
    },
    fire: () => {
      const runs = [...timers.values()];
      timers.clear();
      runs.forEach((run) => run());
    },
    pending: () => timers.size,
  };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

describe("isLedgerRelevant", () => {
  it("counts the ledger, package files and an unnamed event; ignores the rest", () => {
    for (const name of ["plugins.json", "x-1.0.0-abc.tgz", null]) assert.equal(isLedgerRelevant(name), true, String(name));
    for (const name of ["plugins.json.lock", ".cache", "notes.txt", "plugins.json.tmp-123"]) assert.equal(isLedgerRelevant(name), false, name);
  });
});

describe("createReloadScheduler", () => {
  it("gathers a burst of events into one reload after the quiet moment", async () => {
    const timers = fakeTimers();
    const reloads = { count: 0 };
    const reload = () => {
      reloads.count += 1;
      return Promise.resolve();
    };
    const scheduler = createReloadScheduler({ ...timers, quietMs: 300, reload, onError: () => undefined });
    ["x.tgz", "plugins.json", "plugins.json"].forEach((name) => scheduler.notice(name));
    assert.equal(timers.pending(), 1);
    timers.fire();
    await flush();
    assert.equal(reloads.count, 1);
  });

  it("ignores events that cannot change what is offered", () => {
    const timers = fakeTimers();
    const scheduler = createReloadScheduler({ ...timers, quietMs: 300, reload: () => Promise.resolve(), onError: () => undefined });
    scheduler.notice("plugins.json.lock");
    assert.equal(timers.pending(), 0);
  });

  it("runs one reload at a time, and once more when a change arrives during one", async () => {
    const timers = fakeTimers();
    const gate: { open?: () => void } = {};
    const reloads = { started: 0 };
    const scheduler = createReloadScheduler({
      ...timers,
      quietMs: 300,
      reload: () => {
        reloads.started += 1;
        return reloads.started === 1 ? new Promise<void>((resolve) => (gate.open = resolve)) : Promise.resolve();
      },
      onError: () => undefined,
    });
    scheduler.notice("plugins.json");
    timers.fire();
    scheduler.notice("plugins.json");
    timers.fire();
    assert.equal(reloads.started, 1, "a change during a reload waits for it");
    gate.open?.();
    await flush();
    timers.fire();
    await flush();
    assert.equal(reloads.started, 2, "and is read once more afterwards");
  });

  it("reports a failed reload and keeps going", async () => {
    const timers = fakeTimers();
    const errors: unknown[] = [];
    const scheduler = createReloadScheduler({
      ...timers,
      quietMs: 300,
      reload: () => Promise.reject(new Error("bad ledger")),
      onError: (err) => errors.push(err),
    });
    scheduler.notice(null);
    timers.fire();
    await flush();
    assert.equal(errors.length, 1);
    scheduler.notice("plugins.json");
    assert.equal(timers.pending(), 1, "a later change still schedules a reload");
  });
});
