import { beforeEach, afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, lstatSync, rmSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import { copyTreeAtPath } from "../../src/files/copyTree.ts";
import { makeTempDir } from "../helpers/tempDir.js";

const EXECUTABLE = 0o755;
const PRIVATE = 0o700;
const READ_ONLY = 0o555;
const PERMISSION_BITS = 0o777;

describe("copyTreeAtPath", () => {
  const place = { root: "", src: "", outside: "" };

  beforeEach(() => {
    place.root = realpathSync.native(makeTempDir("copy-tree-"));
    place.outside = realpathSync.native(makeTempDir("copy-tree-outside-"));
    place.src = path.join(place.root, "src");
    mkdirSync(path.join(place.src, "deep", "empty"), { recursive: true });
    chmodSync(path.join(place.src, "deep", "empty"), PRIVATE);
    chmodSync(path.join(place.src, "deep"), PRIVATE);
    mkdirSync(path.join(place.src, "locked"));
    writeFileSync(path.join(place.src, "locked", "f"), "f");
    chmodSync(path.join(place.src, "locked"), READ_ONLY);
    writeFileSync(path.join(place.src, "run.sh"), "run", { mode: EXECUTABLE });
    writeFileSync(path.join(place.src, "deep", "a.txt"), "a");
    symlinkSync(path.join(place.src, "deep"), path.join(place.src, "link"), "junction");
  });
  afterEach(() => {
    configureWorkspaceBoundary(null);
    chmodSync(path.join(place.src, "locked"), PRIVATE);
  });

  [true, false].forEach((enforced) => {
    it(`copies files, modes, empty folders and links with the rule ${enforced ? "on" : "off"}`, async () => {
      configureWorkspaceBoundary({ root: place.root, enforced: () => enforced });
      const dest = path.join(place.root, "new", "dest");
      await copyTreeAtPath(place.src, dest);
      assert.deepEqual(readdirSync(dest, { recursive: true }).sort(), readdirSync(place.src, { recursive: true }).sort());
      assert.equal(readFileSync(path.join(dest, "deep", "a.txt"), "utf-8"), "a");
      const modeOf = (dir: string, name: string): number => statSync(path.join(dir, name)).mode & PERMISSION_BITS;
      ["run.sh", "deep", path.join("deep", "empty")].forEach((name) => assert.equal(modeOf(dest, name), modeOf(place.src, name), name));
      // Windows reports no such modes for a folder.
      if (process.platform !== "win32") assert.equal(modeOf(dest, "locked"), READ_ONLY | PRIVATE, "the owner can still replace a read-only folder");
      assert.ok(lstatSync(path.join(dest, "link")).isSymbolicLink());
      rmSync(dest, { recursive: true });
    });
  });

  it("refuses a copy into a folder inside the source, also one reached through a link, before writing", async () => {
    const views = path.join(place.root, "skill", "views");
    mkdirSync(views, { recursive: true });
    symlinkSync(views, path.join(place.root, "author"), "junction");
    await assert.rejects(copyTreeAtPath(views, path.join(place.root, "author", "out")), /inside itself/);
    await assert.rejects(copyTreeAtPath(path.join(place.root, "skill"), path.join(place.root, "skill", "views", "out")), /inside itself/);
    assert.deepEqual(readdirSync(views), []);
  });

  it("writes nothing outside when the folder above comes to lead there while the copy runs", async () => {
    const above = path.join(place.root, "above");
    mkdirSync(above);
    configureWorkspaceBoundary({ root: place.root, enforced: () => true });
    const copying = copyTreeAtPath(place.src, path.join(above, "dest"));
    renameSync(above, path.join(place.root, "moved"));
    symlinkSync(place.outside, above, "junction");
    await assert.rejects(copying, { name: "WorkspaceEscapeError" });
    assert.deepEqual(readdirSync(place.outside), []);
  });
});
