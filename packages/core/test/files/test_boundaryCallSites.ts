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
});
