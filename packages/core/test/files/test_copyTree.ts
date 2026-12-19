import { beforeEach, afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import { copyTreeAtPath } from "../../src/files/copyTree.ts";
import { makeTempDir } from "../helpers/tempDir.js";

const EXECUTABLE = 0o755;
const PERMISSION_BITS = 0o777;
const MANY = 400;

describe("copyTreeAtPath", () => {
  const place = { root: "", src: "", outside: "" };

  beforeEach(() => {
    place.root = realpathSync.native(makeTempDir("copy-tree-"));
    place.outside = realpathSync.native(makeTempDir("copy-tree-outside-"));
    place.src = path.join(place.root, "src");
    mkdirSync(path.join(place.src, "deep", "empty"), { recursive: true });
    writeFileSync(path.join(place.src, "run.sh"), "run", { mode: EXECUTABLE });
    writeFileSync(path.join(place.src, "deep", "a.txt"), "a");
    symlinkSync(path.join(place.src, "deep"), path.join(place.src, "link"), "junction");
  });
  afterEach(() => configureWorkspaceBoundary(null));

  [true, false].forEach((enforced) => {
    it(`copies files, modes, empty folders and links with the rule ${enforced ? "on" : "off"}`, async () => {
      configureWorkspaceBoundary({ root: place.root, enforced: () => enforced });
      const dest = path.join(place.root, "new", "dest");
      await copyTreeAtPath(place.src, dest);
      assert.deepEqual(readdirSync(dest, { recursive: true }).sort(), readdirSync(place.src, { recursive: true }).sort());
      assert.equal(readFileSync(path.join(dest, "deep", "a.txt"), "utf-8"), "a");
      assert.equal(statSync(path.join(dest, "run.sh")).mode & PERMISSION_BITS, statSync(path.join(place.src, "run.sh")).mode & PERMISSION_BITS);
      assert.ok(lstatSync(path.join(dest, "link")).isSymbolicLink());
    });
  });

  it("stops when the folder it is filling comes to lead outside", { skip: process.platform === "win32" }, async () => {
    Array.from({ length: MANY }, (_unused, index) => writeFileSync(path.join(place.src, "deep", `${index}.json`), "{}"));
    configureWorkspaceBoundary({ root: place.root, enforced: () => true });
    const dest = path.join(place.root, "dest");
    const copying = copyTreeAtPath(path.join(place.src, "deep"), dest);
    const swapOnceFilling = (): void => {
      if (lstatSync(dest, { throwIfNoEntry: false }) === undefined || readdirSync(dest).length === 0) {
        setImmediate(swapOnceFilling);
        return;
      }
      renameSync(dest, path.join(place.root, "moved"));
      symlinkSync(place.outside, dest, "junction");
    };
    setImmediate(swapOnceFilling);
    await assert.rejects(copying);
    assert.deepEqual(readdirSync(place.outside), []);
  });
});
