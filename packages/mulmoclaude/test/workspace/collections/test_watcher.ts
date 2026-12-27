import "../../../server/workspace/collections/configure.js"; // configure @mulmoclaude/core/collection host binding for tests
// Watcher-layer tests for the collection-completion bell. Exercises:
//
//  - Boot reconcile (a pending item already on disk gets a bell entry
//    when `startCollectionWatchers` runs).
//  - Runtime collection removal (the schema dir is deleted; a manual
//    `_syncWatchersForTesting` call clears the now-orphaned entry).
//  - Schema flip from no-tracking to tracking (existing items get
//    entries on the next sync — the case Codex flagged).
//  - The per-key single-flight scheduler (`scheduleItemReconcile`):
//    rapid-fire calls coalesce into one publish plus one trailing
//    pass, so concurrent reconciles can't race the engine's write
//    queue into duplicate entries.
//
// `fs.watch` event timing is too flaky to assert against directly —
// the watcher boots fine in production but a Node test that writes a
// file and immediately checks the bell can land before the OS has
// dispatched the event. We exercise the watcher's logic through
// `_syncWatchersForTesting` (sync the watcher set on demand) and
// `_scheduleItemReconcileForTesting` (drive the single-flight slot
// directly).

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { _setFilePathsForTesting, initNotifier, listAll } from "../../../server/notifier/engine.js";
import {
  _scheduleItemReconcileForTesting,
  _tickTimeTriggersForTesting,
  _scheduleCollectionReconcileForTesting,
  _handleStoreChangeForTesting,
  _syncWatchersForTesting,
  startCollectionWatchers,
  stopCollectionWatchers,
} from "../../../server/workspace/collections/watcher.js";
import {
  collectionChangeKey,
  loadCollection,
  setCollectionChangePublisher,
  setFirestoreAccessor,
  setSharedCollectionsSupport,
  storeFor,
} from "@mulmoclaude/core/collection/server";
import type { CollectionSchema } from "../../../server/workspace/collections/types.js";
import type { CollectionChangePayload, FirestoreDoc, FirestoreDocs, LoadedCollection } from "@mulmoclaude/core/collection/server";

// This suite exercises the ENGINE's shared (firestore) store, which lives in
// `@mulmoclaude/core` and is hosted by MulmoTerminal — not by this server,
// which deliberately does not serve shared collections (its workspace holds
// unrelated collections side by side, so one app.json would put them all under
// one roster). The capability is therefore declared HERE, by the test, and
// never by `server/`.
setSharedCollectionsSupport(true);

let workdir: string;
let userDir: string;
let notifierDir: string;

const SLUG = "test-watcher";

// These tests boot the watcher with an EXPLICIT `workspaceRoot` (a tmpdir), so
// the bell ids they produce carry that root. Production does not: the host
// starts its watchers with no root override, and its ids stay the bare
// `collection-completion:<slug>:<itemId>` that `active.json` already holds.
const legacyIdFor = (slug: string, itemId: string): string => `collection-completion:@${workdir}\u0000${slug}:${itemId}`;

function buildSchema(extra: Partial<CollectionSchema> = {}): CollectionSchema {
  return {
    title: "Test Watcher",
    icon: "check_circle",
    dataPath: `data/${SLUG}/items`,
    primaryKey: "id",
    fields: {
      id: { type: "string", label: "ID", primary: true, required: true },
      read: { type: "boolean", label: "Read", required: true },
    },
    completionField: "read",
    completionDoneValues: ["true"],
    ...extra,
  };
}

function writeSchema(schema: CollectionSchema): void {
  const skillDir = path.join(workdir, ".claude/skills", SLUG);
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(path.join(skillDir, "SKILL.md"), `---\nname: ${SLUG}\ndescription: test\n---\nbody\n`);
  writeFileSync(path.join(skillDir, "schema.json"), JSON.stringify(schema));
}

function deleteSchemaDir(): void {
  rmSync(path.join(workdir, ".claude/skills", SLUG), { recursive: true, force: true });
}

function writeItem(itemId: string, body: Record<string, unknown>): void {
  const dataDir = path.join(workdir, "data", SLUG, "items");
  mkdirSync(dataDir, { recursive: true });
  writeFileSync(path.join(dataDir, `${itemId}.json`), JSON.stringify({ id: itemId, ...body }));
}

async function activeCompletionEntries(): Promise<{ id: string; legacyId: string }[]> {
  const entries = await listAll();
  return entries
    .filter((entry) => {
      const data = entry.pluginData as Record<string, unknown> | undefined;
      return data?.legacy === true && typeof data.legacyId === "string" && (data.legacyId as string).startsWith("collection-completion:");
    })
    .map((entry) => ({
      id: entry.id,
      legacyId: (entry.pluginData as Record<string, unknown>).legacyId as string,
    }));
}

beforeEach(async () => {
  workdir = mkdtempSync(path.join(tmpdir(), "test-watcher-"));
  userDir = mkdtempSync(path.join(tmpdir(), "test-watcher-user-"));
  notifierDir = mkdtempSync(path.join(tmpdir(), "test-watcher-notifier-"));
  _setFilePathsForTesting({
    active: path.join(notifierDir, "active.json"),
    history: path.join(notifierDir, "history.json"),
  });
  initNotifier({ publish: () => {} });
  // Make sure a previous test's watcher state didn't leak.
  await stopCollectionWatchers();
});

afterEach(async () => {
  await stopCollectionWatchers();
  // Module-level state: a fixture's fake left wired would let a shared
  // collection resolve in a later test that never set one up.
  setFirestoreAccessor(null);
  rmSync(workdir, { recursive: true, force: true });
  rmSync(userDir, { recursive: true, force: true });
  rmSync(notifierDir, { recursive: true, force: true });
});

// #3160. `stopCollectionWatchers` awaited the boot and the clock tick but not
// the EVENT-driven reconcile passes. A pass still running when teardown
// returned landed its notifier write afterwards — into whatever file the next
// caller had pointed the notifier at. In this suite that is the next test's
// fresh `active.json`, which then holds its own entry plus the stale one: the
// `2 !== 1` seen on macOS CI, where FSEvents' slower delivery widens the
// window.
//
// The assertion is on the CONTRACT rather than on the leak. "Nothing leaked"
// can only be checked after a sleep, and a sleep long enough to be meaningful
// is also long enough to be flaky — which is the bug class this test belongs
// to. "Teardown did not return while a pass was running" is the same property,
// observable without waiting for anything.
describe("stopCollectionWatchers drains in-flight reconciles", () => {
  it("does not return while a reconcile pass is still running", async () => {
    writeSchema(buildSchema());
    writeItem("a", { read: false });
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
    });
    const collection = await loadCollection(SLUG, { workspaceRoot: workdir, userSkillsDir: userDir });
    assert.ok(collection, "fixture must load");

    // Deliberately NOT awaited: this is the pass a file event leaves running.
    let passSettled = false;
    const inFlight = _scheduleItemReconcileForTesting(collection, "a", workdir).then(() => {
      passSettled = true;
    });

    await stopCollectionWatchers();
    // One microtask tick so the `.then` above can run if its promise is already
    // resolved. Without the drain the pass is still mid-IO and no tick helps.
    await Promise.resolve();
    assert.equal(passSettled, true, "teardown returned while a reconcile pass was still running");

    await inFlight;
  });
});

describe("startCollectionWatchers boot reconcile", () => {
  it("publishes bell entries for pending items already on disk at boot", async () => {
    writeSchema(buildSchema());
    writeItem("a", { read: false });
    writeItem("b", { read: true });
    writeItem("c", { read: false });

    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
    });

    const entries = await activeCompletionEntries();
    const legacyIds = entries.map((entry) => entry.legacyId).sort();
    assert.deepEqual(legacyIds, [legacyIdFor(SLUG, "a"), legacyIdFor(SLUG, "c")]);
  });

  it("ignores collections that don't declare completionField", async () => {
    writeSchema(buildSchema({ completionField: undefined, completionDoneValues: undefined }));
    writeItem("a", { read: false });

    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
    });

    assert.equal((await activeCompletionEntries()).length, 0);
  });
});

describe("syncWatchers runtime drift", () => {
  it("clears the entry when the collection is deleted at runtime", async () => {
    writeSchema(buildSchema());
    writeItem("a", { read: false });

    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
    });
    assert.equal((await activeCompletionEntries()).length, 1);

    deleteSchemaDir();
    await _syncWatchersForTesting();

    assert.equal((await activeCompletionEntries()).length, 0);
  });

  it("publishes for a still-pending item when completionField is added later", async () => {
    // Schema without completion tracking + one item.
    writeSchema(buildSchema({ completionField: undefined, completionDoneValues: undefined }));
    writeItem("a", { read: false });

    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
    });
    assert.equal((await activeCompletionEntries()).length, 0);

    // Flip the schema to start tracking — re-sync should fill in the entry.
    writeSchema(buildSchema());
    await _syncWatchersForTesting();

    const entries = await activeCompletionEntries();
    assert.equal(entries.length, 1);
    assert.equal(entries[0]?.legacyId, legacyIdFor(SLUG, "a"));
  });

  it("clears entries when completionField is removed from the schema", async () => {
    writeSchema(buildSchema());
    writeItem("a", { read: false });

    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
    });
    assert.equal((await activeCompletionEntries()).length, 1);

    writeSchema(buildSchema({ completionField: undefined, completionDoneValues: undefined }));
    await _syncWatchersForTesting();

    assert.equal((await activeCompletionEntries()).length, 0);
  });
});

describe("scheduleItemReconcile single-flight", () => {
  it("produces exactly one bell entry from a rapid-fire burst on the same key", async () => {
    writeSchema(buildSchema());
    writeItem("a", { read: false });

    // Discover so the watcher module has discoveryOpts (the
    // single-flight path doesn't need a started watcher, but the
    // reconciler's readItem still needs the right workspaceRoot
    // threaded through).
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
    });
    // Boot reconcile may have already published an entry for the
    // pending item; record that baseline and assert the burst added
    // at most one more (in practice: zero — `ensure*` is idempotent).
    const baseline = (await activeCompletionEntries()).length;

    // Fire ten concurrent reconciles. With the single-flight slot, all
    // ten collapse into one in-flight reconcile + one trailing re-run.
    // Without it, each would `listAll → publish` while the others'
    // writes are still queued, producing duplicate entries.
    const schema = buildSchema();
    const dataDir = path.join(workdir, "data", SLUG, "items");
    const promises = Array.from({ length: 10 }, () =>
      _scheduleItemReconcileForTesting({ slug: SLUG, source: "project", schema, dataDir, skillDir: dataDir } as unknown as LoadedCollection, "a"),
    );
    await Promise.all(promises);

    const after = (await activeCompletionEntries()).length;
    // Either there was already a boot entry (baseline=1, after=1) or
    // there wasn't (baseline=0, after=1). Either way, the burst added
    // at most one entry — never two.
    assert.equal(after, Math.max(baseline, 1), "rapid-fire reconciles must not produce duplicate entries");
  });
});

describe("storage (sqlite) collection reconciliation", () => {
  const DB_SLUG = "test-watcher-db";

  function writeDbSchema(): void {
    const skillDir = path.join(workdir, ".claude/skills", DB_SLUG);
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(path.join(skillDir, "SKILL.md"), `---\nname: ${DB_SLUG}\ndescription: test\n---\nbody\n`);
    writeFileSync(
      path.join(skillDir, "schema.json"),
      JSON.stringify({
        title: "DB Watcher",
        icon: "check_circle",
        storage: { type: "sqlite", path: `data/${DB_SLUG}.db` },
        primaryKey: "id",
        fields: {
          id: { type: "string", label: "ID", primary: true, required: true },
          read: { type: "boolean", label: "Read", required: true },
        },
        completionField: "read",
        completionDoneValues: ["true"],
      }),
    );
  }

  it("bells a pending sqlite record and clears it when it turns done", async () => {
    writeDbSchema();
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
      triggerTickIntervalMs: null,
    });
    const collection = await loadCollection(DB_SLUG, { workspaceRoot: workdir, userSkillsDir: userDir });
    assert.ok(collection);
    const store = storeFor(collection, { workspaceRoot: workdir });
    assert.ok(store.write);

    await store.write("a", { id: "a", read: false });
    await _scheduleCollectionReconcileForTesting(DB_SLUG);
    let legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.ok(legacyIds.includes(legacyIdFor(DB_SLUG, "a")), `expected a bell for a, got ${JSON.stringify(legacyIds)}`);

    await store.write("a", { id: "a", read: true });
    await _scheduleCollectionReconcileForTesting(DB_SLUG);
    legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.ok(!legacyIds.includes(legacyIdFor(DB_SLUG, "a")), "bell must clear once the record is done");
  });

  it("clears the bell when a pending sqlite record is DELETED (stale sweep)", async () => {
    writeDbSchema();
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
      triggerTickIntervalMs: null,
    });
    const collection = await loadCollection(DB_SLUG, { workspaceRoot: workdir, userSkillsDir: userDir });
    assert.ok(collection);
    const store = storeFor(collection, { workspaceRoot: workdir });
    assert.ok(store.write && store.delete);

    await store.write("b", { id: "b", read: false });
    await _scheduleCollectionReconcileForTesting(DB_SLUG);
    let legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.ok(legacyIds.includes(legacyIdFor(DB_SLUG, "b")));

    // One db file holds every record — a delete produces no per-item event,
    // so the full-pass reconcile must pair with the stale sweep (PR #2204
    // review finding) to clear the removed record's bell.
    await store.delete("b");
    await _scheduleCollectionReconcileForTesting(DB_SLUG);
    legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.ok(!legacyIds.includes(legacyIdFor(DB_SLUG, "b")), "bell must clear when the record is deleted");
  });
});

describe("watcher set bookkeeping", () => {
  const BAD_SLUG = "test-watcher-unmountable";

  // Discovery accepts this collection (the dataPath resolves inside the
  // workspace and need not exist yet), but mounting it CANNOT succeed: a
  // regular file sits where the records directory would go, so the starter's
  // `mkdir` throws ENOTDIR, gets logged, and the collection stays out of
  // `watchers` — the "attempted but not mounted" shape.
  function writeUnmountableSchema(): void {
    // The records dir path itself is a regular FILE: discovery still accepts
    // the schema (the path resolves inside the workspace), but the starter's
    // `mkdir` on it throws, so the watcher never mounts.
    const blocker = path.join(workdir, "data", "blocked", "items");
    mkdirSync(path.dirname(blocker), { recursive: true });
    writeFileSync(blocker, "not a directory");
    const skillDir = path.join(workdir, ".claude/skills", BAD_SLUG);
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(path.join(skillDir, "SKILL.md"), `---\nname: ${BAD_SLUG}\ndescription: test\n---\nbody\n`);
    writeFileSync(
      path.join(skillDir, "schema.json"),
      JSON.stringify({
        title: "Unmountable",
        icon: "warning",
        dataPath: "data/blocked/items",
        primaryKey: "id",
        fields: { id: { type: "string", label: "ID", primary: true, required: true } },
      }),
    );
  }

  it("a collection that never mounts does not make every tick look like a mutation", async () => {
    writeUnmountableSchema();
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
      triggerTickIntervalMs: null,
    });

    // Nothing changed between these two ticks. Before the fix, the retried
    // collection reported a mutation every time, so the stale sweep ran on
    // every rediscovery poll for as long as the failure persisted.
    assert.equal(await _syncWatchersForTesting(), false, "a quiet tick must not sweep");
    assert.equal(await _syncWatchersForTesting(), false, "and must stay quiet");
  });

  it("still reports a mutation when a watcher really mounts", async () => {
    writeUnmountableSchema();
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
      triggerTickIntervalMs: null,
    });
    assert.equal(await _syncWatchersForTesting(), false);

    // A real, mountable collection appearing IS a mutation — the fix must not
    // suppress that signal.
    writeSchema(buildSchema());
    assert.equal(await _syncWatchersForTesting(), true, "a newly mounted watcher must still sweep");
  });
});

describe("dataSource (csv) collection — bells now reconcile", () => {
  const CSV_SLUG = "test-watcher-csv-bell";

  function writeCsvSchema(overrides: Record<string, unknown> = {}): void {
    const skillDir = path.join(workdir, ".claude/skills", CSV_SLUG);
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(path.join(skillDir, "SKILL.md"), `---\nname: ${CSV_SLUG}\ndescription: test\n---\nbody\n`);
    writeFileSync(
      path.join(skillDir, "schema.json"),
      JSON.stringify({
        title: "CSV Bells",
        icon: "table",
        dataSource: { type: "csv", path: `data/${CSV_SLUG}.csv` },
        primaryKey: "id",
        fields: {
          id: { type: "string", label: "ID", primary: true },
          read: { type: "string", label: "Read" },
        },
        completionField: "read",
        completionDoneValues: ["true"],
        ...overrides,
      }),
    );
  }

  function writeCsvCollection(rows: string): void {
    const csv = path.join(workdir, "data", `${CSV_SLUG}.csv`);
    mkdirSync(path.dirname(csv), { recursive: true });
    writeFileSync(csv, rows);
    writeCsvSchema();
  }

  // `completionField` is NOT among the keys zod forbids on a dataSource
  // collection, so a CSV collection may declare bells — but the old
  // dataSource watcher only published, never reconciled, and the clock tick
  // skipped dataSource outright. The bells therefore never fired. Routing
  // every backend through the same store-reported change fixes it
  // structurally rather than by adding another special case.
  it("bells a pending row from the boot reconcile", async () => {
    writeCsvCollection("id,read\na,false\n");
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
      triggerTickIntervalMs: null,
    });
    const legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.ok(legacyIds.includes(legacyIdFor(CSV_SLUG, "a")), "a pending CSV row must bell");
  });

  it("clears the bell once the row turns done", async () => {
    writeCsvCollection("id,read\na,false\n");
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
      triggerTickIntervalMs: null,
    });
    assert.equal((await activeCompletionEntries()).length, 1);

    writeFileSync(path.join(workdir, "data", `${CSV_SLUG}.csv`), "id,read\na,true\n");
    await _scheduleCollectionReconcileForTesting(CSV_SLUG);

    const legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.ok(!legacyIds.includes(legacyIdFor(CSV_SLUG, "a")), "the bell must clear when the row is done");
  });

  // Codex review on PR #2243: the clock tick hard-skipped dataSource, with
  // the rationale "no reconcilable records (and zod forbids `spawn`)". zod
  // forbids `spawn`, but NOT `triggerField` — and the skip sat BEFORE the
  // triggerField gate, so it swallowed that case too. A trigger date is the
  // one state change that arrives with the file untouched, so a CSV row that
  // was pending-but-not-yet-due could never bell: no data event to react to,
  // and the clock path refused to look.
  it("bells a row whose trigger date passes while the file never changes", async () => {
    writeCsvCollection("id,dueOn,read\na,2026-06-10,false\n");
    writeCsvSchema({
      fields: {
        id: { type: "string", label: "ID", primary: true },
        dueOn: { type: "date", label: "Due" },
        read: { type: "string", label: "Read" },
      },
      triggerField: "dueOn",
    });
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
      triggerTickIntervalMs: null,
    });
    await _tickTimeTriggersForTesting(new Date(2026, 5, 9));
    assert.equal((await activeCompletionEntries()).length, 0, "precondition: not due yet, so no bell");

    // Only the clock moves — the CSV is byte-identical.
    await _tickTimeTriggersForTesting(new Date(2026, 5, 10));

    const legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.deepEqual(legacyIds, [legacyIdFor(CSV_SLUG, "a")], "the clock tick must bell the now-due row");
  });

  // Codex review on PR #2243: routing CSV through the shared reconcile made
  // boot and data events derive bells, but the schema-change pass kept the
  // old dataSource shortcut of publishing without reconciling. Completion
  // rules live in the SCHEMA, so editing them changes which rows are pending
  // while every row stays byte-identical — the one change a data event can
  // never report.
  //
  // The assertion deliberately runs in the CREATE direction. A rule edit that
  // turns a pending row done is also cleared by the stale sweep that closes
  // the tick, so it passes with or without the fix; only a row that becomes
  // NEWLY pending isolates the re-derivation, because no sweep invents bells.
  it("bells a row that a schema-only edit turns pending", async () => {
    writeCsvCollection("id,read\na,true\n");
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
      triggerTickIntervalMs: null,
    });
    assert.equal((await activeCompletionEntries()).length, 0, "precondition: the row counts as done, so no bell");

    // Same row, new rule: only "yes" means done, so "true" is now pending.
    writeCsvSchema({ completionDoneValues: ["yes"] });
    await _syncWatchersForTesting();

    const legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.deepEqual(legacyIds, [legacyIdFor(CSV_SLUG, "a")], "the schema pass must derive the new bell");
  });
});

describe("store change handling uses the CURRENT schema", () => {
  // Codex review on PR #2243: the subscription callback used to close over
  // the collection resolved at mount time. A schema-only edit refreshes the
  // watcher entry in place (nothing remounts, because the storage location
  // didn't move), so a stale closure would keep reconciling against the old
  // rules and undo what the schema-change pass had just converged on.
  it("stops belling an item after completionField is removed from the schema", async () => {
    writeSchema(buildSchema());
    writeItem("a", { read: false });
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
      triggerTickIntervalMs: null,
    });
    assert.equal((await activeCompletionEntries()).length, 1, "precondition: the bell exists");

    // Schema-only edit: drop completion tracking. The sync pass converges
    // the bell away and refreshes the watcher's cached collection.
    writeSchema(buildSchema({ completionField: undefined, completionDoneValues: undefined }));
    await _syncWatchersForTesting();
    assert.equal((await activeCompletionEntries()).length, 0, "the schema pass must clear it");

    // Now a record event arrives, exactly as the live subscription would
    // deliver it. With a stale snapshot this re-created the bell.
    await _handleStoreChangeForTesting(SLUG, { kind: "item", itemId: "a" });
    assert.equal((await activeCompletionEntries()).length, 0, "a later event must not resurrect it under the old schema");
  });
});

describe("a watch that cannot arm is retried, not marked mounted", () => {
  // Codex review on PR #2243: moving the fs.watch behind the store contract
  // made arming asynchronous, and the bridge that adapted it back to a
  // synchronous unsubscribe dropped the failure on the floor. The slug was
  // then registered as mounted, and `startNewWatchers` skips slugs already in
  // `watchers` — so nothing ever re-armed it and the collection served stale
  // data until the process restarted. Before the refactor the inline
  // `fs.watch` threw, `startWatcherFor` returned false, and the next sync
  // tick retried.
  //
  // The arm failure is induced the way it stays deterministic: `watchDirectory`
  // starts with `mkdir(dir, { recursive: true })`, which throws ENOTDIR when a
  // REGULAR FILE sits on the records path. No inotify exhaustion needed.
  function blockRecordsDir(): void {
    const dataDir = path.join(workdir, "data", SLUG, "items");
    mkdirSync(path.dirname(dataDir), { recursive: true });
    writeFileSync(dataDir, "not a directory");
  }

  it("remounts on a later sync once the obstruction clears", async () => {
    writeSchema(buildSchema());
    blockRecordsDir();
    await startCollectionWatchers({
      discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
      rediscoveryIntervalMs: null,
      triggerTickIntervalMs: null,
    });

    // The obstruction goes away (the agent removes the stray file and writes
    // a real record). A watcher wrongly marked mounted never comes back for it.
    rmSync(path.join(workdir, "data", SLUG, "items"), { force: true });
    writeItem("a", { read: false });
    assert.equal(await _syncWatchersForTesting(), true, "the retry must mount the collection it failed to arm");

    const legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.deepEqual(legacyIds, [legacyIdFor(SLUG, "a")], "and its boot reconcile must bell the pending item");
  });
});

// ---------------------------------------------------------------------------
// Shared (firestore-backed) collections. Their store DOES implement `watch`
// (an `onSnapshot` listener), so a record that moves in Firestore reports
// itself, exactly like a file edited on disk — which is what takes this backend
// out of `tickUnwatchedCollections`. These pin that the live path runs, that a
// mount still bells what was already pending, and that a closed session stays
// an ordinary state rather than an error or a data loss.
// ---------------------------------------------------------------------------

const SHARED_APP_ID = "app_test_7f3a";

// A shared collection's bell is keyed by its APP, not by the root this
// repository happens to be checked out into — the same obligation seen from two
// worktrees is one bell. Spelled out here rather than imported, like
// `legacyIdFor` above: it is a cross-app on-disk format.
const sharedLegacyIdFor = (slug: string, itemId: string): string => `collection-completion:#${SHARED_APP_ID}\u0000${slug}:${itemId}`;

/** In-memory `FirestoreDocs`, keyed only by document id: these tests never
 *  exercise two collection paths at once, and the path itself is pinned in
 *  test_storeContract.ts. */
function makeFakeDocs(seed: Record<string, unknown>[]): FakeDocs {
  const rows = new Map<string, unknown>(seed.map((record) => [record.id as string, record]));
  const listeners: ((ids: string[], meta: { initial: boolean }) => void)[] = [];
  return {
    emit: (ids: string[], initial = false) => {
      for (const notify of listeners) notify(ids, { initial });
    },
    listenerCount: () => listeners.length,
    list: () => {
      const entries: FirestoreDoc[] = [...rows.entries()].map(([docId, data]) => ({ id: docId, data }));
      entries.sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
      return Promise.resolve(entries);
    },
    get: (_path, docId) => Promise.resolve(rows.get(docId) ?? null),
    set: (_path, docId, data) => {
      rows.set(docId, data);
      return Promise.resolve();
    },
    create: (_path, docId, data) => {
      if (rows.has(docId)) return Promise.resolve(false);
      rows.set(docId, data);
      return Promise.resolve(true);
    },
    update: (_path, docId, change) => {
      const changed = rows.has(docId) ? change(rows.get(docId)) : null;
      if (changed) rows.set(docId, changed);
      return Promise.resolve(changed !== null);
    },
    delete: (_path, docId) => Promise.resolve(rows.delete(docId)),
    watch: (_path, onChanged) => {
      listeners.push(onChanged);
      return () => {
        const index = listeners.indexOf(onChanged);
        if (index >= 0) listeners.splice(index, 1);
      };
    },
    timestamp: (seconds, nanoseconds) => ({ seconds, nanoseconds }),
  };
}

/** The fake seam plus the control a live-update test needs: drive a snapshot
 *  the way Firestore would after someone else wrote a record. */
type FakeDocs = FirestoreDocs & { emit: (ids: string[], initial?: boolean) => void; listenerCount: () => number };

/** Wait for the listener's reaction to land. `emit` is synchronous (so is
 *  Firestore's callback), but what it starts — read the record, decide the
 *  bell, write the notifier file — is not, and the watcher deliberately does
 *  not await it (a slow reconcile must not stall the snapshot). Polling rather
 *  than a fixed sleep: the number of turns is an implementation detail, and a
 *  sleep long enough to be safe is long enough to be slow.
 *
 *  The budget is a DEADLINE, not a number of attempts (#2890). An attempt costs
 *  the sleep plus whatever `done()` reads, so a counted budget silently means a
 *  different amount of time per platform — the Windows runner, where this went
 *  red once, was in fact waiting LONGER in wall-clock terms than Linux, which
 *  is not what a reader of `attempt < 200` would assume.
 *
 *  The deadline is deliberately far above any plausible normal case rather than
 *  tuned near the observed worst one. A generous ceiling cannot hide a broken
 *  listener — the assertion still fails, just later — and ten seconds of a CI
 *  job spent only on a genuine failure is a price worth paying to stop a red
 *  that means nothing. */
const WAIT_UNTIL_DEADLINE_MS = 10_000;
const WAIT_UNTIL_POLL_MS = 5;
const EXPIRED = Symbol("deadline expired");

/** One timer for the whole wait, raced against every step. Checking the clock
 *  only between steps would leave the deadline unenforced for as long as
 *  `done()` runs — a check that never settles would hang the job rather than
 *  fail it, which is the failure mode this budget exists to prevent (Codex
 *  review on #2908). `cancel` keeps a finished wait from leaving a live timer. */
function deadlineSignal(budget_ms: number): { expired: Promise<typeof EXPIRED>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout>;
  const expired = new Promise<typeof EXPIRED>((resolve) => {
    timer = setTimeout(() => resolve(EXPIRED), budget_ms);
  });
  return { expired, cancel: () => clearTimeout(timer) };
}

async function waitUntil(done: () => Promise<boolean>, what: string): Promise<void> {
  const startedAt = Date.now();
  const { expired, cancel } = deadlineSignal(WAIT_UNTIL_DEADLINE_MS);
  try {
    for (;;) {
      const checked = await Promise.race([done(), expired]);
      if (checked === true) return;
      if (checked === EXPIRED) break;
      const slept = await Promise.race([new Promise((resolve) => setTimeout(resolve, WAIT_UNTIL_POLL_MS)), expired]);
      if (slept === EXPIRED) break;
    }
  } finally {
    cancel();
  }
  assert.fail(`timed out waiting for ${what} after ${Date.now() - startedAt}ms`);
}

function connectFake(docs: FakeDocs): void {
  setFirestoreAccessor(() => ({ docs, email: "owner@example.com", uid: "uid_owner" }));
}

function writeSharedSchema(slug: string, extra: Record<string, unknown> = {}, appId: string = SHARED_APP_ID): void {
  writeFileSync(path.join(workdir, "app.json"), JSON.stringify({ aid: appId }));
  const skillDir = path.join(workdir, ".claude/skills", slug);
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(path.join(skillDir, "SKILL.md"), `---\nname: ${slug}\ndescription: test\n---\nbody\n`);
  writeFileSync(
    path.join(skillDir, "schema.json"),
    JSON.stringify({
      title: "Cloud",
      icon: "cloud",
      storage: { type: "firestore" },
      primaryKey: "id",
      fields: {
        id: { type: "string", label: "ID", primary: true, required: true },
        read: { type: "boolean", label: "Read", required: true },
      },
      ...extra,
    }),
  );
}

const BELLS = { completionField: "read", completionDoneValues: ["true"] };

const startForTest = () =>
  startCollectionWatchers({
    discoveryOpts: { workspaceRoot: workdir, userSkillsDir: userDir },
    rediscoveryIntervalMs: null,
    triggerTickIntervalMs: null,
  });

describe("shared collection — the watcher set stays quiet", () => {
  const FS_SLUG = "test-watcher-firestore";

  // A collection with no file to watch is still MOUNTED (a store without
  // `watch` registers, just without live updates). Were it not, every
  // rediscovery poll would try to mount it again, report a mutation, and sweep
  // — a permanent 30 s sweep loop.
  it("does not report a mutation on repeat ticks (no permanent sweep loop)", async () => {
    writeSharedSchema(FS_SLUG);
    connectFake(makeFakeDocs([]));
    await startForTest();
    assert.equal(await _syncWatchersForTesting(workdir), false, "first quiet tick must not sweep");
    assert.equal(await _syncWatchersForTesting(workdir), false, "second quiet tick must not sweep");
  });

  it("still reports a mutation when a watchable collection really appears", async () => {
    writeSharedSchema(FS_SLUG);
    connectFake(makeFakeDocs([]));
    await startForTest();
    assert.equal(await _syncWatchersForTesting(workdir), false);
    writeSchema(buildSchema());
    assert.equal(await _syncWatchersForTesting(workdir), true, "a newly mounted watcher must still sweep");
  });
});

describe("shared collection — declared bells actually run", () => {
  const FSB_SLUG = "test-watcher-fs-bell";

  // Two paths, and both have to work: what was ALREADY pending when the server
  // started is belled by the mount's boot reconcile, and what changes AFTER
  // that arrives through the listener.
  it("bells what was pending at mount, and clears it when the record turns done remotely", async () => {
    writeSharedSchema(FSB_SLUG, BELLS);
    const docs = makeFakeDocs([{ id: "a", read: false }]);
    connectFake(docs);
    await startForTest();

    const legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.ok(legacyIds.includes(sharedLegacyIdFor(FSB_SLUG, "a")), "the mount's boot reconcile must bell a pending record");

    // Someone else marks it done, in Firestore. The listener is what tells us
    // — no clock tick is involved, and none is waited for.
    await docs.set("ignored", "a", { id: "a", read: true });
    docs.emit(["a"]);
    await waitUntil(
      async () => !(await activeCompletionEntries()).map((entry) => entry.legacyId).includes(sharedLegacyIdFor(FSB_SLUG, "a")),
      "the listener to clear the bell",
    );
  });

  it("survives a closed session — no throw, and it mounts once connected", async () => {
    writeSharedSchema(FSB_SLUG, BELLS);
    setFirestoreAccessor(null); // no remote-host session
    await startForTest();
    // A disconnected session is an ordinary state: the store refuses to arm
    // (`watch` resolves to null), so the collection is simply not mounted yet.
    await assert.doesNotReject(() => _tickTimeTriggersForTesting(undefined, workdir));
    assert.equal((await activeCompletionEntries()).length, 0);

    connectFake(makeFakeDocs([{ id: "a", read: false }]));
    assert.equal(await _syncWatchersForTesting(workdir), true, "the retry must mount what it could not arm");
    const legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.ok(legacyIds.includes(sharedLegacyIdFor(FSB_SLUG, "a")), "and its boot reconcile must bell the pending record");
  });

  // A failed pass learns nothing, so it must change nothing — least of all
  // clear bells a successful pass derived.
  it("a failed pass after a successful one does not wipe what the successful one derived", async () => {
    writeSharedSchema(FSB_SLUG, BELLS);
    connectFake(makeFakeDocs([{ id: "a", read: false }]));
    await startForTest();
    assert.ok((await activeCompletionEntries()).map((entry) => entry.legacyId).includes(sharedLegacyIdFor(FSB_SLUG, "a")), "precondition: the bell exists");

    setFirestoreAccessor(null); // the session closes again
    await _tickTimeTriggersForTesting(undefined, workdir);
    assert.ok(
      (await activeCompletionEntries()).map((entry) => entry.legacyId).includes(sharedLegacyIdFor(FSB_SLUG, "a")),
      "a disconnected tick must leave the previous pass's bells alone",
    );
  });
});

describe("shared collection — bells don't outlive their schema", () => {
  const FSD_SLUG = "test-watcher-fs-drop";

  // Removing `completionField` drops the collection out of the reconcile set
  // at once, so the bell has to be cleared by something. That something is the
  // rediscovery pass — `reconcileChangedSchemas` sees the schema move and pairs
  // it with a sweep, exactly as it does for every other backend. No record
  // changed, so the listener has nothing to say about it.
  it("clears bells when completionField is removed from the schema", async () => {
    writeSharedSchema(FSD_SLUG, BELLS);
    connectFake(makeFakeDocs([{ id: "a", read: false }]));
    await startForTest();

    let legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.ok(legacyIds.includes(sharedLegacyIdFor(FSD_SLUG, "a")), "precondition: the bell exists");

    writeSharedSchema(FSD_SLUG); // schema edited — no more completion tracking
    assert.equal(await _syncWatchersForTesting(workdir), true, "a changed schema is a real mutation");
    legacyIds = (await activeCompletionEntries()).map((entry) => entry.legacyId);
    assert.ok(!legacyIds.includes(sharedLegacyIdFor(FSD_SLUG, "a")), "bell must not outlive the field that declared it");
  });
});

describe("shared collection — the live refresh reaches the app's own channel", () => {
  const FSC_SLUG = "test-watcher-fs-channel";

  // A shared collection is not keyed by this checkout: `(aid, cid)` is its
  // identity, and the same collection is open in every clone. Published as
  // `(root, slug)` the refresh goes to a channel no shared subscriber listens
  // on — the live update never arrives, and nothing errors.
  it("publishes a record change under the app, not under this checkout's root", async () => {
    writeSharedSchema(FSC_SLUG);
    const docs = makeFakeDocs([{ id: "a", read: false }]);
    connectFake(docs);
    const published: CollectionChangePayload[] = [];
    setCollectionChangePublisher((payload) => published.push(payload));
    try {
      await startForTest();
      assert.equal(docs.listenerCount(), 1, "the mount must arm a listener");
      published.length = 0;

      await docs.set("ignored", "a", { id: "a", read: true });
      docs.emit(["a"]);
      await waitUntil(async () => Promise.resolve(published.length > 0), "the listener's change to be published");

      const payload = published.at(-1);
      assert.ok(payload);
      assert.deepEqual(collectionChangeKey(payload, workdir), { kind: "shared", aid: SHARED_APP_ID, cid: FSC_SLUG });
      assert.equal(Object.hasOwn(payload, "root"), false, "a shared change carries no root");
      // And it is an upsert: the record is still there. The file check this
      // replaced answers "gone" for every shared record, because there is no
      // item file — so every live change used to publish as a DELETE.
      assert.equal(payload.op, "upsert");
    } finally {
      setCollectionChangePublisher(null);
    }
  });
});

describe("shared collection — the app is part of what is mounted", () => {
  const FSA_SLUG = "test-watcher-fs-app";
  const OTHER_APP_ID = "app_test_other";

  // `aid` is resolved from the repository's `app.json`, not from the schema, so
  // a repointed app.json changes where the records live while every schema file
  // stays byte-identical. A mount keyed on the schema alone would keep
  // listening to the OLD app forever: the collection would serve the NEW app's
  // records and be woken by the old one's changes.
  it("remounts when app.json is repointed at another app", async () => {
    writeSharedSchema(FSA_SLUG);
    const docs = makeFakeDocs([{ id: "a", read: false }]);
    connectFake(docs);
    const published: CollectionChangePayload[] = [];
    setCollectionChangePublisher((payload) => published.push(payload));
    try {
      await startForTest();
      assert.equal(docs.listenerCount(), 1);

      writeSharedSchema(FSA_SLUG, {}, OTHER_APP_ID); // same schema, different app
      assert.equal(await _syncWatchersForTesting(workdir), true, "a moved backend is a real mutation");
      assert.equal(docs.listenerCount(), 1, "the old listener must be detached, not left running beside the new one");

      published.length = 0;
      docs.emit(["a"]);
      await waitUntil(async () => Promise.resolve(published.length > 0), "the remounted listener's change");
      const payload = published.at(-1);
      assert.ok(payload);
      assert.deepEqual(collectionChangeKey(payload, workdir), { kind: "shared", aid: OTHER_APP_ID, cid: FSA_SLUG });
    } finally {
      setCollectionChangePublisher(null);
    }
  });
});
