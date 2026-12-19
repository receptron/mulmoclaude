// The callers, with the boundary enforced: what each removes or creates stays put when its folder is a link out.
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import { stateLockPath, withCalendarStateLock } from "../../src/google/calendarStateLock.ts";
import { mirrorSkillDelete } from "../../src/skill-bridge/index.ts";
import { deleteItem, writeItem } from "../../src/collection/server/io.ts";
import type { LoadedCollection } from "../../src/collection/server/index.ts";
import { loadCalendarShadow, saveCalendarShadow } from "../../src/google/calendarPushState.ts";
import { pushCollectionNow } from "../../src/google/collectionPush.ts";
import { watchDirectory } from "../../src/collection/server/watchFs.ts";

const LONG_AGO = new Date(0);
let base = "";
let root = "";
let outside = "";

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(path.join(tmpdir(), "boundary-callers-")));
  root = path.join(base, "ws");
  outside = path.join(base, "outside");
  mkdirSync(root);
  mkdirSync(outside);
  configureWorkspaceBoundary({ root, enforced: () => true });
});
afterEach(() => {
  configureWorkspaceBoundary(null);
  rmSync(base, { recursive: true, force: true });
});

function linkOut(...parts: string[]): string {
  const link = path.join(root, ...parts);
  mkdirSync(path.dirname(link), { recursive: true });
  symlinkSync(outside, link, "junction");
  return link;
}

const calendarCollection = (): LoadedCollection => ({
  slug: "events",
  source: "project",
  schema: {
    title: "Events",
    icon: "event",
    dataPath: "data/events/items",
    primaryKey: "id",
    fields: { id: { type: "string", label: "ID", primary: true } },
    googleCalendar: { map: {} },
  },
  dataDir: path.join(root, "data", "events", "items"),
  skillDir: path.join(root, ".claude", "skills", "events"),
});

describe("callers of the workspace boundary", () => {
  it("does not reclaim a stale calendar lock in a linked folder", async () => {
    const lockPath = stateLockPath(path.join(linkOut("data", "calendar"), "state.json"));
    writeFileSync(path.join(outside, "state.json.lock"), "{}");
    utimesSync(path.join(outside, "state.json.lock"), LONG_AGO, LONG_AGO);
    await assert.rejects(
      withCalendarStateLock(lockPath, async () => undefined),
      { name: "WorkspaceEscapeError" },
    );
    assert.deepEqual(readdirSync(outside), ["state.json.lock"]);
  });

  it("asks again where the calendar lock leads after waiting for it", async () => {
    const folder = path.join(root, "data", "calendar");
    mkdirSync(folder, { recursive: true });
    const lockPath = stateLockPath(path.join(folder, "state.json"));
    writeFileSync(lockPath, JSON.stringify({ holder: "another host" }));
    let now = Date.now();
    const clock = {
      now: () => now,
      sleep: async (wait_ms: number) => {
        now += wait_ms;
        rmSync(folder, { recursive: true, force: true });
        symlinkSync(outside, folder, "junction");
      },
    };
    let ran = false;
    await assert.rejects(
      withCalendarStateLock(
        lockPath,
        async () => {
          ran = true;
        },
        clock,
      ),
      { name: "WorkspaceEscapeError" },
    );
    assert.deepEqual([ran, readdirSync(outside)], [false, []]);
  });

  it("does not remove a mirrored skill in a linked folder", () => {
    linkOut(".claude", "skills");
    mkdirSync(path.join(outside, "theirs"));
    assert.throws(() => mirrorSkillDelete(root, "theirs"), { name: "WorkspaceEscapeError" });
    assert.deepEqual(readdirSync(outside), ["theirs"]);
  });

  it("refuses a record in a folder that is a link to nothing", async () => {
    const dataDir = path.join(root, "data", "events", "items");
    mkdirSync(path.dirname(dataDir), { recursive: true });
    symlinkSync(path.join(outside, "missing"), dataDir, "junction");
    assert.equal((await writeItem(dataDir, "a", { id: "a" }, { workspaceRoot: root })).kind, "path-escape");
    assert.equal((await deleteItem(dataDir, "a", { workspaceRoot: root })).kind, "path-escape");
    assert.deepEqual(readdirSync(outside), []);
  });

  it("does not create a folder to watch behind a link", async () => {
    const watcher = await watchDirectory(
      path.join(linkOut("data"), "new", "items"),
      () => true,
      () => undefined,
    );
    assert.equal(watcher, null);
    assert.deepEqual(readdirSync(outside), []);
  });

  it("sends nothing to Google when the calendar state folder is a link out", async () => {
    linkOut("data", "calendar");
    const asked: string[] = [];
    const ask = (what: string) => async (): Promise<never> => {
      asked.push(what);
      throw new Error(what);
    };
    const deps = {
      findCollection: ask("collection"),
      isLinked: ask("link"),
      accessToken: ask("token"),
      calendarMeta: ask("meta"),
      createEvent: ask("create"),
      updateEvent: ask("update"),
    };
    await assert.rejects(pushCollectionNow(calendarCollection(), root, deps), { name: "WorkspaceEscapeError" });
    assert.deepEqual(asked, []);
  });

  const unexpected = async (): Promise<never> => assert.fail("Google was asked to change something");
  const pushDeps = {
    findCollection: unexpected,
    isLinked: unexpected,
    accessToken: async () => "token",
    calendarMeta: async () => ({ accessRole: "owner", timeZone: "UTC" }),
    createEvent: unexpected,
    updateEvent: unexpected,
    // Google answers that the event is gone, so a record read as deleted drops its baseline entry.
    fetchEvent: async () => null,
    deleteEvent: unexpected,
  };

  /** A calendar that carries deletions, with one event pushed earlier. */
  async function pushedBefore(): Promise<LoadedCollection> {
    const pushed = { summary: "Lunch", start: "2026-01-01", end: "2026-01-02", colorId: "", description: "", location: "" };
    await saveCalendarShadow(undefined, { abc123: pushed }, root);
    const collection = calendarCollection();
    collection.schema.googleCalendar = { map: {}, propagateDeletes: true };
    mkdirSync(path.dirname(collection.dataDir), { recursive: true });
    return collection;
  }

  const keptIds = async (): Promise<string[]> => Object.keys(await loadCalendarShadow(undefined, root));

  function withDatabase(collection: LoadedCollection): string {
    collection.schema.storage = { type: "sqlite", path: "data/events/items.db" };
    collection.storageFile = path.join(root, "data", "events", "items.db");
    return collection.storageFile;
  }

  const unreachable: [string, () => string][] = [
    ["a link to nothing", () => path.join(outside, "missing")],
    ["a link out", () => outside],
  ];
  unreachable.forEach(([name, target]) => {
    it(`deletes nothing in Google when the records folder is ${name}`, async () => {
      const collection = await pushedBefore();
      symlinkSync(target(), collection.dataDir, "junction");
      await assert.rejects(pushCollectionNow(collection, root, pushDeps), /cannot be reached/);
      assert.deepEqual(await keptIds(), ["abc123"]);
    });
  });

  it("deletes nothing in Google when the database is a folder", async () => {
    const collection = await pushedBefore();
    mkdirSync(withDatabase(collection));
    await assert.rejects(pushCollectionNow(collection, root, pushDeps), /cannot be reached/);
    assert.deepEqual(await keptIds(), ["abc123"]);
  });

  it("deletes nothing in Google for a record file that cannot be read", async () => {
    const collection = await pushedBefore();
    mkdirSync(collection.dataDir);
    writeFileSync(path.join(collection.dataDir, "abc123.json"), "{bad");
    await pushCollectionNow(collection, root, pushDeps);
    assert.deepEqual(await keptIds(), ["abc123"]);
  });

  it("deletes nothing in Google for a database record that cannot be read", async () => {
    const collection = await pushedBefore();
    const database = new DatabaseSync(withDatabase(collection));
    database.exec("CREATE TABLE records (id TEXT PRIMARY KEY, record TEXT NOT NULL); INSERT INTO records VALUES ('abc123', '{bad')");
    database.close();
    await pushCollectionNow(collection, root, pushDeps);
    assert.deepEqual(await keptIds(), ["abc123"]);
  });

  it("forgets the event of a record that is gone", async () => {
    await pushCollectionNow(await pushedBefore(), root, pushDeps);
    assert.deepEqual(await keptIds(), []);
  });
});
