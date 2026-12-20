// Which skill entries an import or delete may treat as its own. Two entries can share an identity without being one skill (two
// hard links to one link), so the identity alone must never make another name the operation's own.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { folderEntryId, isOwnSkill, type CollectionPlaces, type OwnSkill } from "../../src/collection/server/livePlaces.ts";
import { makeTempDir } from "../helpers/tempDir.js";

const placesNamed = (slug: string): CollectionPlaces => ({ slug, skills: [], records: [], userOwned: [] });

function skillsDirWith(...entries: string[]): string {
  const dir = makeTempDir("own-skill-");
  entries.forEach((name) => mkdirSync(path.join(dir, name)));
  return dir;
}

/** An operation on `slug` that sees `sharedWith`'s entry as its own, as two names for one entry would look. */
const ownSharing = (dir: string, slug: string, sharedWith: string): OwnSkill => ({
  slug,
  skillDirs: [dir],
  entries: new Set([folderEntryId(path.join(dir, sharedWith))].filter((found): found is string => found !== null)),
});

describe("isOwnSkill", () => {
  it("is its own name", () => {
    const dir = skillsDirWith("movies");
    assert.equal(isOwnSkill(placesNamed("movies"), ownSharing(dir, "movies", "movies")), true);
  });

  it("is never another name, even one whose entry it shares", () => {
    const dir = skillsDirWith("books");
    assert.equal(isOwnSkill(placesNamed("books"), ownSharing(dir, "movies", "books")), false);
  });

  it("is another spelling of its name whose folder entry it shares", () => {
    const dir = skillsDirWith("Movies");
    assert.equal(isOwnSkill(placesNamed("Movies"), ownSharing(dir, "movies", "Movies")), true);
  });

  it("is not another spelling whose folder entry it does not share", () => {
    const dir = skillsDirWith("Movies", "other");
    assert.equal(isOwnSkill(placesNamed("Movies"), ownSharing(dir, "movies", "other")), false);
  });

  it("is not another spelling whose entry is a link", () => {
    const dir = skillsDirWith("target");
    symlinkSync(path.join(dir, "target"), path.join(dir, "Movies"), "junction");
    assert.equal(folderEntryId(path.join(dir, "Movies")), null);
    assert.equal(isOwnSkill(placesNamed("Movies"), { slug: "movies", skillDirs: [dir], entries: new Set(["any"]) }), false);
  });

  it("has no identity for a missing entry or a file", () => {
    const dir = skillsDirWith();
    writeFileSync(path.join(dir, "file"), "");
    assert.equal(folderEntryId(path.join(dir, "missing")), null);
    assert.equal(folderEntryId(path.join(dir, "file")), null);
    assert.notEqual(folderEntryId(dir), null);
  });
});
