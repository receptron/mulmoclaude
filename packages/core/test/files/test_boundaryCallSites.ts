// The callers, with the boundary enforced: what each removes or creates stays put when its folder is a link out.
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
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

  const unreachable: [string, () => string][] = [
    ["a link to nothing", () => path.join(outside, "missing")],
    ["a link out", () => outside],
  ];
  unreachable.forEach(([name, target]) => {
    it(`deletes nothing in Google when the records folder is ${name}`, async () => {
      await saveCalendarShadow(
        undefined,
        { abc123: { summary: "Lunch", start: "2026-01-01", end: "2026-01-02", colorId: "", description: "", location: "" } },
        root,
      );
      const collection = calendarCollection();
      collection.schema.googleCalendar = { map: {}, propagateDeletes: true };
      mkdirSync(path.dirname(collection.dataDir), { recursive: true });
      symlinkSync(target(), collection.dataDir, "junction");
      const unexpected = async (): Promise<never> => assert.fail("Google was asked to change something");
      const deps = {
        findCollection: unexpected,
        isLinked: unexpected,
        accessToken: async () => "token",
        calendarMeta: async () => ({ accessRole: "owner", timeZone: "UTC" }),
        createEvent: unexpected,
        updateEvent: unexpected,
        fetchEvent: unexpected,
        deleteEvent: unexpected,
      };
      await assert.rejects(pushCollectionNow(collection, root, deps), /cannot be reached/);
      assert.deepEqual(Object.keys(await loadCalendarShadow(undefined, root)), ["abc123"]);
    });
  });
});
