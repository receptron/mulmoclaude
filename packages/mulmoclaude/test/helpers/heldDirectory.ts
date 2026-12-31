// Starts a write or delete while the test itself holds the directory's lock.

import assert from "node:assert/strict";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { withDirectoryLock } from "../../server/utils/files/directory-lock.js";

const UNHELD_WRITES = 50;

/** Long enough for an operation that does not wait for the lock to finish: many whole writes, one after another. */
async function letUnheldWorkFinish(): Promise<void> {
  const elsewhere = await mkdtemp(path.join(tmpdir(), "unheld-"));
  for (let index = 0; index < UNHELD_WRITES; index += 1) {
    await writeFile(path.join(elsewhere, "staging"), "x");
    await rename(path.join(elsewhere, "staging"), path.join(elsewhere, "file"));
  }
  await rm(elsewhere, { recursive: true, force: true });
}

async function howItEnds(work: Promise<unknown>): Promise<PromiseSettledResult<unknown>> {
  try {
    return { status: "fulfilled", value: await work };
  } catch (reason) {
    return { status: "rejected", reason };
  }
}

/** Runs `whileWaiting` once `operation` has had its chance to run and before the lock is released; then reports how it ended.
 *  A slow machine can only hide a missing lock, never fail a correct one. */
export async function startWhileHeld(directory: string, operation: () => Promise<unknown>, whileWaiting: () => void): Promise<PromiseSettledResult<unknown>> {
  const started: Promise<PromiseSettledResult<unknown>>[] = [];
  await withDirectoryLock(directory, async () => {
    started.push(howItEnds(operation()));
    await letUnheldWorkFinish();
    whileWaiting();
  });
  const [outcome] = await Promise.all(started);
  assert.ok(outcome);
  return outcome;
}
