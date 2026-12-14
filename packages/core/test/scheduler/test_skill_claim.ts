import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CLAIM_RETENTION_MS, SKILL_CLAIMS_DIR, claimScheduledWindow, pruneClaims, staleClaimNames } from "../../src/scheduler/skill-claim.ts";

const WINDOW_MS = Date.UTC(2026, 11, 14, 9, 0);
const ONE_HOUR_MS = 3_600_000;

function withRoot(body: (root: string) => Promise<void>): () => Promise<void> {
  return async () => {
    const root = mkdtempSync(path.join(tmpdir(), "skill-claim-"));
    try {
      await body(root);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };
}

test(
  "the first claim of a window wins and every later one loses",
  withRoot(async (root) => {
    assert.equal(await claimScheduledWindow(root, "skill.a", WINDOW_MS), true);
    assert.equal(await claimScheduledWindow(root, "skill.a", WINDOW_MS), false);
  }),
);

test(
  "concurrent claims of one window have exactly one winner",
  withRoot(async (root) => {
    const results = await Promise.all(Array.from({ length: 16 }, () => claimScheduledWindow(root, "skill.a", WINDOW_MS)));
    assert.equal(results.filter(Boolean).length, 1);
  }),
);

test(
  "windows and tasks are claimed independently",
  withRoot(async (root) => {
    assert.equal(await claimScheduledWindow(root, "skill.a", WINDOW_MS), true);
    assert.equal(await claimScheduledWindow(root, "skill.a", WINDOW_MS + ONE_HOUR_MS), true);
    assert.equal(await claimScheduledWindow(root, "skill.b", WINDOW_MS), true);
  }),
);

test(
  "a task id is one directory level, whatever characters it holds",
  withRoot(async (root) => {
    assert.equal(await claimScheduledWindow(root, "skill.proj/../x:y", WINDOW_MS), true);
    assert.deepEqual(readdirSync(path.join(root, SKILL_CLAIMS_DIR)), [encodeURIComponent("skill.proj/../x:y")]);
  }),
);

test("staleClaimNames: only numeric names older than the retention window", () => {
  const newest = WINDOW_MS;
  const old = String(newest - CLAIM_RETENTION_MS - 1);
  const edge = String(newest - CLAIM_RETENTION_MS);
  assert.deepEqual(staleClaimNames([old, edge, String(newest), "notes.txt", ""], newest), [old]);
  assert.deepEqual(staleClaimNames([], newest), []);
});

test(
  "pruneClaims removes stale claims, keeps recent ones, and tolerates a missing directory",
  withRoot(async (root) => {
    await pruneClaims(root, "skill.none", WINDOW_MS);
    const old = WINDOW_MS - CLAIM_RETENTION_MS - ONE_HOUR_MS;
    await claimScheduledWindow(root, "skill.a", old);
    await claimScheduledWindow(root, "skill.a", WINDOW_MS);
    await pruneClaims(root, "skill.a", WINDOW_MS);
    assert.deepEqual(readdirSync(path.join(root, SKILL_CLAIMS_DIR, "skill.a")), [String(WINDOW_MS)]);
  }),
);
