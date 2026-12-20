import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { assertSameFolder, reachedFolderId } from "../../src/files/folderIdentity.ts";
import { makeTempDir } from "../helpers/tempDir.js";

describe("assertSameFolder", () => {
  it("passes for the folder the identity was taken of, and through a link to it", () => {
    const root = makeTempDir("folder-identity-");
    const dir = path.join(root, "a");
    mkdirSync(dir);
    const identity = reachedFolderId(dir);
    writeFileSync(path.join(dir, "x.txt"), "x");
    assert.doesNotThrow(() => assertSameFolder(dir, identity));
    symlinkSync(dir, path.join(root, "link"), "junction");
    assert.doesNotThrow(() => assertSameFolder(path.join(root, "link"), identity));
  });

  it("throws for a folder moved and made again, for one that is gone, and for no identity", () => {
    const root = makeTempDir("folder-identity-");
    const dir = path.join(root, "a");
    mkdirSync(dir);
    const identity = reachedFolderId(dir);
    renameSync(dir, path.join(root, "moved"));
    assert.throws(() => assertSameFolder(dir, identity), /moved or replaced/);
    mkdirSync(dir);
    assert.throws(() => assertSameFolder(dir, identity), /moved or replaced/);
    assert.throws(() => assertSameFolder(path.join(root, "moved"), null), /moved or replaced/);
  });

  it("has no identity for a missing path or a file", () => {
    const root = makeTempDir("folder-identity-");
    writeFileSync(path.join(root, "f"), "x");
    assert.equal(reachedFolderId(path.join(root, "missing")), null);
    assert.equal(reachedFolderId(path.join(root, "f")), null);
  });
});
