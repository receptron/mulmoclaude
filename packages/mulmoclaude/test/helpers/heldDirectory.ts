// Starts a write or delete while the test itself holds the directory's lock.

import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { directoryLocks, withDirectoryLock } from "../../server/utils/files/directory-lock.js";

async function howItEnds(work: Promise<unknown>): Promise<PromiseSettledResult<unknown>> {
  try {
    return { status: "fulfilled", value: await work };
  } catch (reason) {
    return { status: "rejected", reason };
  }
}

const lastInLine = (): Promise<unknown> | undefined => [...directoryLocks.values()].at(-1);

/** Runs `whileWaiting` once `operation` is in line for the lock the test holds, or has ended without waiting for it;
 *  then releases the lock and reports how the operation ended. No other lock may be in use. */
export async function startWhileHeld(directory: string, operation: () => Promise<unknown>, whileWaiting: () => void): Promise<PromiseSettledResult<unknown>> {
  const started: Promise<PromiseSettledResult<unknown>>[] = [];
  await withDirectoryLock(directory, async () => {
    const held = lastInLine();
    assert.ok(held);
    const progress = { ended: false };
    const ending = howItEnds(operation()).finally(() => {
      progress.ended = true;
    });
    started.push(ending);
    while (!progress.ended && [...directoryLocks.values()].includes(held)) await setImmediate();
    whileWaiting();
  });
  const [outcome] = await Promise.all(started);
  assert.ok(outcome);
  return outcome;
}
