import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { listFolderOrEmpty, listOrEmpty } from "../../src/files/missing.ts";
import { makeTempDir } from "../helpers/tempDir.js";

describe("listOrEmpty", () => {
  const place = { root: "" };
  const inRoot = (...parts: string[]): string => path.join(place.root, ...parts);
  beforeEach(() => {
    place.root = makeTempDir("missing-");
  });

  it("lists a folder, and reads one that is not there as empty", async () => {
    mkdirSync(inRoot("items"));
    writeFileSync(inRoot("items", "a.json"), "{}");
    assert.deepEqual(await listOrEmpty(inRoot("items")), ["a.json"]);
    assert.deepEqual(await listOrEmpty(inRoot("gone")), []);
    assert.deepEqual(await listOrEmpty(inRoot("gone", "deeper", "items")), []);
  });

  it("rejects for a link to nothing, as the folder or above it, and for a file", async () => {
    symlinkSync(inRoot("nowhere"), inRoot("link"), "junction");
    writeFileSync(inRoot("file"), "text");
    await assert.rejects(listOrEmpty(inRoot("link")));
    await assert.rejects(listOrEmpty(inRoot("link", "items")));
    await assert.rejects(listOrEmpty(inRoot("file")));
  });

  it("listFolderOrEmpty reads a file where the folder would be as empty, and still rejects for a link to nothing", async () => {
    writeFileSync(inRoot("file"), "text");
    symlinkSync(inRoot("nowhere"), inRoot("link"), "junction");
    assert.deepEqual(await listFolderOrEmpty(inRoot("file")), []);
    assert.deepEqual(await listFolderOrEmpty(inRoot("file", "below")), []);
    assert.deepEqual(await listFolderOrEmpty(inRoot("gone")), []);
    await assert.rejects(listFolderOrEmpty(inRoot("link")));
  });
});
