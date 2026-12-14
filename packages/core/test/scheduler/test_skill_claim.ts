import { test } from "node:test";
import assert from "node:assert/strict";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { CLAIM_RETENTION_MS, SKILL_CLAIMS_DIR, claimDirName, claimScheduledWindow, pruneClaims, staleClaimNames } from "../../src/scheduler/skill-claim.ts";
import { ONE_HOUR_MS } from "../../src/scheduler/time-units.ts";

const WINDOW_MS = Date.UTC(2026, 11, 14, 9, 0);
const CONCURRENT_CLAIMS = 16;
const MAX_PORTABLE_NAME_LENGTH = 64;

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

const taskDir = (root: string, taskId: string): string => path.join(root, SKILL_CLAIMS_DIR, claimDirName(taskId));

test(
  "the first claim of a window wins and every later one loses",
  withRoot(async (root) => {
    assert.equal(await claimScheduledWindow(root, "skill.a", WINDOW_MS), true);
    assert.equal(await claimScheduledWindow(root, "skill.a", WINDOW_MS), false);
    assert.deepEqual(readdirSync(taskDir(root, "skill.a")), [String(WINDOW_MS)]);
  }),
);

test(
  "concurrent claims of one window have exactly one winner",
  withRoot(async (root) => {
    const results = await Promise.all(Array.from({ length: CONCURRENT_CLAIMS }, () => claimScheduledWindow(root, "skill.a", WINDOW_MS)));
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

test("claimDirName: the first 32 hex digits of the id's SHA-256, a format both hosts must share", () => {
  assert.equal(claimDirName("skill.a"), "ffe3d9f8b8dc6818a7c607c87de04652");
});

test("claimDirName: one short lowercase hex segment for any id, distinct per id", () => {
  const ids = ["skill.a", "skill.A", "..", ".", "", "skill.proj/../x:y", `skill.${"あ".repeat(200)}`, "CON", "skill.a."];
  const names = ids.map(claimDirName);
  names.forEach((name) => {
    assert.match(name, /^[0-9a-f]+$/);
    assert.ok(name.length <= MAX_PORTABLE_NAME_LENGTH);
  });
  assert.equal(new Set(names).size, ids.length);
});

test(
  "an id that escaping would leave unsafe stays inside the claims directory",
  withRoot(async (root) => {
    assert.equal(await claimScheduledWindow(root, "..", WINDOW_MS), true);
    assert.equal(await claimScheduledWindow(root, `skill.${"あ".repeat(200)}`, WINDOW_MS), true);
    assert.deepEqual(readdirSync(path.join(root, "config", "scheduler")), ["claims"]);
  }),
);

test(
  "a claim refuses a task directory that is a link",
  withRoot(async (root) => {
    const elsewhere = path.join(root, "elsewhere");
    mkdirSync(elsewhere);
    mkdirSync(path.join(root, SKILL_CLAIMS_DIR), { recursive: true });
    symlinkSync(elsewhere, taskDir(root, "skill.a"), "dir");
    await assert.rejects(claimScheduledWindow(root, "skill.a", WINDOW_MS), /not a plain directory/);
    assert.deepEqual(readdirSync(elsewhere), []);
  }),
);

test(
  "a claim refuses a linked ancestor of the claims directory",
  withRoot(async (root) => {
    const elsewhere = path.join(root, "elsewhere");
    mkdirSync(elsewhere);
    mkdirSync(path.join(root, "config"));
    symlinkSync(elsewhere, path.join(root, "config", "scheduler"), "dir");
    await assert.rejects(claimScheduledWindow(root, "skill.a", WINDOW_MS), /not a plain directory/);
    assert.deepEqual(readdirSync(elsewhere), []);
  }),
);

test(
  "a claim creates nothing through a linked config directory",
  withRoot(async (root) => {
    const elsewhere = path.join(root, "elsewhere");
    mkdirSync(elsewhere);
    symlinkSync(elsewhere, path.join(root, "config"), "dir");
    await assert.rejects(claimScheduledWindow(root, "skill.a", WINDOW_MS), /not a plain directory/);
    assert.deepEqual(readdirSync(elsewhere), []);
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
    assert.deepEqual(readdirSync(taskDir(root, "skill.a")), [String(WINDOW_MS)]);
  }),
);

test(
  "pruneClaims deletes nothing through a linked task directory",
  withRoot(async (root) => {
    const elsewhere = path.join(root, "elsewhere");
    mkdirSync(elsewhere);
    const victim = String(WINDOW_MS - CLAIM_RETENTION_MS - ONE_HOUR_MS);
    writeFileSync(path.join(elsewhere, victim), "");
    mkdirSync(path.join(root, SKILL_CLAIMS_DIR), { recursive: true });
    symlinkSync(elsewhere, taskDir(root, "skill.a"), "dir");
    await pruneClaims(root, "skill.a", WINDOW_MS);
    assert.deepEqual(readdirSync(elsewhere), [victim]);
  }),
);

test(
  "pruneClaims leaves a stale name that is a link, and the file it points at",
  withRoot(async (root) => {
    await claimScheduledWindow(root, "skill.a", WINDOW_MS);
    const target = path.join(root, "kept.txt");
    writeFileSync(target, "");
    const stale = String(WINDOW_MS - CLAIM_RETENTION_MS - ONE_HOUR_MS);
    symlinkSync(target, path.join(taskDir(root, "skill.a"), stale));
    await pruneClaims(root, "skill.a", WINDOW_MS);
    assert.ok(lstatSync(path.join(taskDir(root, "skill.a"), stale)).isSymbolicLink());
    assert.ok(lstatSync(target).isFile());
  }),
);

test(
  "pruneClaims leaves a stale name that is a directory, not a file",
  withRoot(async (root) => {
    await claimScheduledWindow(root, "skill.a", WINDOW_MS);
    const stale = String(WINDOW_MS - CLAIM_RETENTION_MS - ONE_HOUR_MS);
    mkdirSync(path.join(taskDir(root, "skill.a"), stale));
    await pruneClaims(root, "skill.a", WINDOW_MS);
    assert.deepEqual(readdirSync(taskDir(root, "skill.a")).sort(), [String(WINDOW_MS), stale].sort());
  }),
);

test(
  "a window on a fraction of a millisecond is claimed under its whole milliseconds",
  withRoot(async (root) => {
    assert.equal(await claimScheduledWindow(root, "skill.a", WINDOW_MS + 0.25), true);
    assert.equal(await claimScheduledWindow(root, "skill.a", WINDOW_MS + 0.75), false);
    assert.deepEqual(readdirSync(taskDir(root, "skill.a")), [String(WINDOW_MS)]);
  }),
);
