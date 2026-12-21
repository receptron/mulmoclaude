import "../../../server/workspace/collections/configure.js"; // configure @mulmoclaude/core/collection host binding for tests
// deleteCollection — archives a restorable copy, then removes all three
// on-disk locations (staging skill, active mirror, records). Also pins
// the scope guards: user-scope and preset (`mc-*`) collections refuse.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { configureWorkspaceBoundary } from "@mulmoclaude/core/files";
import {
  collectionChangeCount,
  deleteCollection,
  loadCollection,
  storeFor,
  withCollectionChange,
  type LoadedCollection,
} from "@mulmoclaude/core/collection/server";
import type { CollectionSchema, CollectionSource } from "../../../server/workspace/collections/types.js";

const LONGER_THAN_A_DELETE_MS = 300;
const READ_ONLY = 0o555;
// Windows has no such permission on a folder, and root is not held by it.
const ignoresPermissions = process.platform === "win32" || process.getuid?.() === 0;

let workdir: string;

function schemaFor(slug: string): CollectionSchema {
  return {
    title: "Restaurants",
    icon: "restaurant",
    dataPath: `data/${slug}/items`,
    primaryKey: "id",
    fields: { id: { type: "string", label: "ID", primary: true } },
  };
}

/** Lay down the three on-disk locations for `slug` and return the
 *  LoadedCollection a discovery pass would have produced. */
function seedCollection(slug: string, source: CollectionSource): LoadedCollection {
  const schema = schemaFor(slug);
  const stagingDir = path.join(workdir, "data", "skills", slug);
  const skillDir = path.join(workdir, ".claude", "skills", slug);
  const dataDir = path.join(workdir, "data", slug, "items");
  for (const dir of [stagingDir, skillDir, dataDir]) mkdirSync(dir, { recursive: true });
  for (const dir of [stagingDir, skillDir]) {
    writeFileSync(path.join(dir, "schema.json"), JSON.stringify(schema));
    writeFileSync(path.join(dir, "SKILL.md"), `# ${slug}`);
  }
  writeFileSync(path.join(dataDir, "acme.json"), JSON.stringify({ id: "acme" }));
  writeFileSync(path.join(dataDir, "globex.json"), JSON.stringify({ id: "globex" }));
  return { slug, source, schema, dataDir, skillDir };
}

/** The collection `seedCollection` describes, without laying anything down again. */
const seedLoaded = (slug: string): LoadedCollection => ({
  slug,
  source: "project",
  schema: schemaFor(slug),
  dataDir: path.join(workdir, "data", slug, "items"),
  skillDir: path.join(workdir, ".claude", "skills", slug),
});

beforeEach(() => {
  workdir = mkdtempSync(path.join(tmpdir(), "collections-delete-"));
});

afterEach(() => {
  rmSync(workdir, { recursive: true, force: true });
});

describe("deleteCollection", () => {
  it("archives a copy and removes all three locations", async () => {
    const collection = seedCollection("restaurants", "project");
    const result = await deleteCollection(collection, { workspaceRoot: workdir, dateStamp: "2026-05-31" });

    assert.equal(result.kind, "ok");
    if (result.kind !== "ok") return;
    assert.ok(result.archivePath.startsWith(path.join("archive", "2026-05-31-")), `unexpected archivePath: ${result.archivePath}`);

    // All three sources are gone.
    assert.equal(existsSync(path.join(workdir, "data", "skills", "restaurants")), false, "staging skill remains");
    assert.equal(existsSync(path.join(workdir, ".claude", "skills", "restaurants")), false, "active mirror remains");
    assert.equal(existsSync(path.join(workdir, "data", "restaurants")), false, "records (and empty parent) remain");

    // The backup holds one skill copy, the records, and RESTORE.md.
    const archiveDir = path.join(workdir, result.archivePath);
    assert.ok(existsSync(path.join(archiveDir, "skill", "schema.json")), "archived schema.json missing");
    assert.ok(existsSync(path.join(archiveDir, "skill", "SKILL.md")), "archived SKILL.md missing");
    assert.ok(existsSync(path.join(archiveDir, "records", "acme.json")), "archived record missing");
    assert.ok(existsSync(path.join(archiveDir, "records", "globex.json")), "archived record missing");
    const restore = readFileSync(path.join(archiveDir, "RESTORE.md"), "utf-8");
    assert.match(restore, /restaurants/);
    assert.match(restore, /data\/restaurants\/items/);
  });

  [path.join("data", "ingest-state"), "archive"].forEach((dir) => {
    it(`removes nothing when ${dir} is a link to nothing`, async () => {
      const collection = seedCollection("restaurants", "project");
      symlinkSync(path.join(workdir, "..", "missing-folder"), path.join(workdir, dir), "junction");
      configureWorkspaceBoundary({ root: workdir, enforced: () => true });
      try {
        assert.equal((await deleteCollection(collection, { workspaceRoot: workdir })).kind, "path-escape");
      } finally {
        configureWorkspaceBoundary(null);
      }
      assert.equal(existsSync(path.join(collection.skillDir, "SKILL.md")), true);
      assert.equal(existsSync(path.join(collection.dataDir, "acme.json")), true);
      assert.equal(existsSync(path.join(workdir, "archive")), false);
    });
  });

  it("removes nothing outside when a folder comes to lead there while the delete runs", async () => {
    const collection = seedCollection("restaurants", "project");
    const outside = mkdtempSync(path.join(tmpdir(), "collections-delete-outside-"));
    mkdirSync(path.join(outside, "items"));
    configureWorkspaceBoundary({ root: workdir, enforced: () => true });
    try {
      const removal = deleteCollection(collection, { workspaceRoot: workdir });
      renameSync(path.join(workdir, "data", "restaurants"), path.join(workdir, "moved"));
      symlinkSync(outside, path.join(workdir, "data", "restaurants"), "junction");
      // Refused either where the records are looked up again, or where they are removed.
      const outcome = await removal.then(
        (result) => result.kind,
        (err: unknown) => (err instanceof Error ? err.name : String(err)),
      );
      assert.ok(["changed", "WorkspaceEscapeError"].includes(outcome), outcome);
      assert.ok(existsSync(path.join(outside, "items")));
    } finally {
      configureWorkspaceBoundary(null);
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it("removes the copy an interrupted import set aside, so that it does not come back, and keeps what an earlier version filled", async () => {
    const collection = seedCollection("restaurants", "project");
    const skills = path.join(workdir, "data", "skills");
    [
      ".mulmoclaude-previous-restaurants.0e0e0e0e-0000-4000-8000-000000000000",
      ".mulmoclaude-replacing-restaurants",
      ".mulmoclaude-previous-other.0e0e0e0e-0000-4000-8000-000000000000",
    ].forEach((name) => mkdirSync(path.join(skills, name)));
    writeFileSync(path.join(skills, ".mulmoclaude-replacing-restaurants", "keep.txt"), "theirs");
    assert.equal((await deleteCollection(collection, { workspaceRoot: workdir })).kind, "ok");
    assert.deepEqual(readdirSync(skills).sort(), [".mulmoclaude-previous-other.0e0e0e0e-0000-4000-8000-000000000000", ".mulmoclaude-replacing-restaurants"]);
    assert.equal(readFileSync(path.join(skills, ".mulmoclaude-replacing-restaurants", "keep.txt"), "utf-8"), "theirs");
  });

  it("archives the active skill, and keeps a folder at a name no swap gives", async () => {
    const collection = seedCollection("restaurants", "project");
    const skills = path.join(workdir, "data", "skills");
    rmSync(path.join(skills, "restaurants"), { recursive: true, force: true });
    mkdirSync(path.join(skills, ".mulmoclaude-previous-restaurants"));
    writeFileSync(path.join(skills, ".mulmoclaude-previous-restaurants", "junk.txt"), "junk");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "ok");
    const archived = result.kind === "ok" ? path.join(workdir, result.archivePath, "skill", "SKILL.md") : "";
    assert.ok(existsSync(archived), archived);
    assert.equal(readFileSync(path.join(skills, ".mulmoclaude-previous-restaurants", "junk.txt"), "utf-8"), "junk");
  });

  it("archives the active skill, and keeps a file at a name no swap gives", async () => {
    const collection = seedCollection("restaurants", "project");
    const skills = path.join(workdir, "data", "skills");
    rmSync(path.join(skills, "restaurants"), { recursive: true, force: true });
    const unrelated = path.join(skills, ".mulmoclaude-previous-restaurants");
    writeFileSync(unrelated, "unrelated file");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "ok");
    const archived = result.kind === "ok" ? path.join(workdir, result.archivePath, "skill", "SKILL.md") : "";
    assert.ok(existsSync(archived), archived);
    assert.equal(readFileSync(unrelated, "utf-8"), "unrelated file");
  });

  it("archives the copy an interrupted import left aside, with what its mirror does not have", async () => {
    const collection = seedCollection("restaurants", "project");
    const skills = path.join(workdir, "data", "skills");
    mkdirSync(path.join(skills, "restaurants", "views"));
    writeFileSync(path.join(skills, "restaurants", "views", "map.html"), "<p>only here</p>");
    renameSync(path.join(skills, "restaurants"), path.join(skills, ".mulmoclaude-previous-restaurants.0e0e0e0e-0000-4000-8000-000000000000"));
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "ok");
    if (result.kind !== "ok") return;
    assert.ok(existsSync(path.join(workdir, result.archivePath, "skill", "views", "map.html")));
    assert.deepEqual(readdirSync(skills), []);
  });

  it("waits for an import or another delete in the same workspace", async () => {
    const collection = seedCollection("restaurants", "project");
    const deletingRef: { promise?: ReturnType<typeof deleteCollection> } = {};
    const whileHeld = await withCollectionChange(workdir, async () => {
      deletingRef.promise = deleteCollection(collection, { workspaceRoot: workdir });
      const waited = new Promise((resolve) => setTimeout(() => resolve("waited"), LONGER_THAN_A_DELETE_MS));
      return Promise.race([deletingRef.promise.then(() => "deleted"), waited]);
    });
    assert.equal(whileHeld, "waited");
    assert.equal((await deletingRef.promise)?.kind, "ok");
    assert.equal(existsSync(collection.skillDir), false);
  });

  it("removes nothing when another collection took the name while the delete waited", async () => {
    const collection = seedCollection("restaurants", "project");
    const moved = { ...collection, dataDir: path.join(workdir, "data", "collections", "restaurants", "items") };
    const result = await deleteCollection(moved, { workspaceRoot: workdir });
    assert.equal(result.kind, "changed");
    assert.ok(existsSync(collection.skillDir));
    assert.ok(existsSync(collection.dataDir));
  });

  it("removes nothing when another delete or an import ran after the collection was loaded", async () => {
    const kept = seedCollection("restaurants", "project");
    const other = seedCollection("cafes", "project");
    const changesSeen = collectionChangeCount(workdir);
    assert.equal((await deleteCollection(other, { workspaceRoot: workdir })).kind, "ok");
    assert.equal((await deleteCollection(kept, { workspaceRoot: workdir, changesSeen })).kind, "changed");
    assert.ok(existsSync(kept.skillDir));
    assert.ok(existsSync(kept.dataDir));
    assert.equal((await deleteCollection(kept, { workspaceRoot: workdir, changesSeen: collectionChangeCount(workdir) })).kind, "ok");
  });

  it("removes set-aside copies that hold a read-only folder, before the collection", { skip: ignoresPermissions }, async () => {
    const collection = seedCollection("restaurants", "project");
    const aside = path.join(workdir, "data", "skills", ".mulmoclaude-previous-restaurants.0e0e0e0e-0000-4000-8000-000000000000");
    mkdirSync(path.join(aside, "views"), { recursive: true });
    writeFileSync(path.join(aside, "views", "a.html"), "a");
    chmodSync(path.join(aside, "views"), READ_ONLY);
    // A collection that is present wins over its set-aside copy, so that copy is removed, not restored.
    assert.equal((await deleteCollection(collection, { workspaceRoot: workdir })).kind, "ok");
    assert.deepEqual(readdirSync(path.join(workdir, "data", "skills")), []);
  });

  it("refuses, removing nothing, when the archive would sit inside a folder the delete removes", async () => {
    const collection = seedCollection("restaurants", "project");
    mkdirSync(path.join(collection.skillDir, "backup"));
    symlinkSync(path.join(collection.skillDir, "backup"), path.join(workdir, "archive"), "junction");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.ok(existsSync(path.join(collection.skillDir, "SKILL.md")));
  });

  it("refuses, removing nothing, when the active skills folder sits inside a folder the delete removes", async () => {
    seedCollection("restaurants", "project");
    const activeInside = path.join(workdir, "data", "skills", "restaurants", "active");
    renameSync(path.join(workdir, ".claude", "skills"), activeInside);
    mkdirSync(path.join(activeInside, "other"));
    writeFileSync(path.join(activeInside, "other", "SKILL.md"), "other");
    symlinkSync(activeInside, path.join(workdir, ".claude", "skills"), "junction");
    const collection: LoadedCollection = { ...seedLoaded("restaurants"), skillDir: path.join(workdir, ".claude", "skills", "restaurants") };
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.equal(readFileSync(path.join(activeInside, "other", "SKILL.md"), "utf-8"), "other");
  });

  it("refuses, removing nothing, when the installed skills folder sits inside a folder the delete removes", async () => {
    const collection = seedCollection("restaurants", "project");
    const skillsDir = path.join(workdir, "data", "skills");
    const moved = path.join(collection.skillDir, "installed");
    renameSync(skillsDir, moved);
    symlinkSync(moved, skillsDir, "junction");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.ok(existsSync(path.join(moved, "restaurants", "SKILL.md")));
  });

  it("deletes, archiving the installation, when the active copy is a link to it", async () => {
    const collection = seedCollection("restaurants", "project");
    rmSync(collection.skillDir, { recursive: true });
    symlinkSync(path.join(workdir, "data", "skills", "restaurants"), collection.skillDir, "junction");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "ok");
    const archived = path.join(workdir, result.kind === "ok" ? result.archivePath : "", "skill");
    assert.ok(lstatSync(archived).isDirectory());
    assert.equal(readFileSync(path.join(archived, "SKILL.md"), "utf-8"), "# restaurants");
  });

  it("refuses, removing nothing, when a skill that is not a collection lives in a folder it removes", async () => {
    seedCollection("restaurants", "project");
    const notes = path.join(workdir, "data", "skills", "restaurants", "notes");
    mkdirSync(notes, { recursive: true });
    writeFileSync(path.join(notes, "SKILL.md"), "# notes");
    symlinkSync(notes, path.join(workdir, ".claude", "skills", "notes"), "junction");
    const result = await deleteCollection(seedLoaded("restaurants"), { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.ok(existsSync(path.join(notes, "SKILL.md")));
  });

  it("deletes a collection whose installation is spelled in another case, on a volume that ignores case", async (ctx) => {
    const collection = seedCollection("restaurants", "project");
    const installed = path.join(workdir, "data", "skills", "restaurants");
    if (!existsSync(path.join(workdir, "data", "skills", "RESTAURANTS"))) {
      ctx.skip("this volume tells case apart");
      return;
    }
    renameSync(installed, `${installed}-moving`);
    renameSync(`${installed}-moving`, path.join(workdir, "data", "skills", "Restaurants"));
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "ok");
  });

  it("removes nothing when its records are reached through a folder it removes first", async () => {
    seedCollection("restaurants", "project");
    const root = realpathSync.native(workdir);
    const installed = path.join(root, "data", "skills", "restaurants");
    rmSync(path.join(root, "data", "restaurants"), { recursive: true });
    mkdirSync(path.join(installed, "items"));
    writeFileSync(path.join(installed, "items", "acme.json"), "{}");
    symlinkSync(installed, path.join(root, "data", "restaurants"), "junction");
    const collection: LoadedCollection = {
      ...seedLoaded("restaurants"),
      skillDir: path.join(root, ".claude", "skills", "restaurants"),
      dataDir: path.join(root, "data", "restaurants", "items"),
    };
    configureWorkspaceBoundary({ root, enforced: () => true });
    try {
      const result = await deleteCollection(collection, { workspaceRoot: root });
      assert.equal(result.kind, "path-escape");
    } finally {
      configureWorkspaceBoundary(null);
    }
    assert.ok(existsSync(path.join(installed, "items", "acme.json")));
    assert.ok(existsSync(path.join(collection.skillDir, "SKILL.md")));
  });

  it("refuses, removing nothing, a delete that would clear a set-aside copy holding a skill whose installation is a link to this one", async () => {
    const collection = seedCollection("restaurants", "project");
    const skills = path.join(workdir, "data", "skills");
    symlinkSync(path.join(skills, "restaurants"), path.join(skills, "books"), "junction");
    const notes = path.join(skills, ".mulmoclaude-previous-restaurants.0e0e0e0e-0000-4000-8000-000000000000", "notes");
    mkdirSync(notes, { recursive: true });
    writeFileSync(path.join(notes, "SKILL.md"), "# notes");
    symlinkSync(notes, path.join(path.dirname(collection.skillDir), "books"), "junction");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.ok(existsSync(path.join(notes, "SKILL.md")));
  });

  it("deletes a collection while another skill is a link to itself", { skip: process.platform === "win32" }, async () => {
    const collection = seedCollection("restaurants", "project");
    symlinkSync("loop", path.join(path.dirname(collection.skillDir), "loop"));
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "ok");
    assert.ok(lstatSync(path.join(path.dirname(collection.skillDir), "loop")).isSymbolicLink());
  });

  it("removes nothing when its records are reached through a link that leads through the folder it removes first", async () => {
    seedCollection("restaurants", "project");
    const root = realpathSync.native(workdir);
    rmSync(path.join(root, "data", "restaurants"), { recursive: true });
    mkdirSync(path.join(root, "data", "skills", "actual", "items"), { recursive: true });
    writeFileSync(path.join(root, "data", "skills", "actual", "items", "acme.json"), "{}");
    const throughInstallation = [root, "data", "skills", "restaurants", "..", "actual"].join(path.sep);
    symlinkSync(throughInstallation, path.join(root, "data", "restaurants"), "junction");
    if (process.platform !== "win32") assert.equal(readlinkSync(path.join(root, "data", "restaurants")), throughInstallation);
    const collection: LoadedCollection = {
      ...seedLoaded("restaurants"),
      skillDir: path.join(root, ".claude", "skills", "restaurants"),
      dataDir: path.join(root, "data", "restaurants", "items"),
    };
    configureWorkspaceBoundary({ root, enforced: () => true });
    try {
      const result = await deleteCollection(collection, { workspaceRoot: root });
      assert.equal(result.kind, "path-escape");
    } finally {
      configureWorkspaceBoundary(null);
    }
    assert.ok(existsSync(path.join(root, "data", "skills", "actual", "items", "acme.json")));
    assert.ok(existsSync(path.join(collection.skillDir, "SKILL.md")));
  });

  it("deletes a collection asked for by another case of its name, on a volume that ignores case", async (ctx) => {
    seedCollection("Restaurants", "project");
    if (!existsSync(path.join(workdir, ".claude", "skills", "restaurants"))) {
      ctx.skip("this volume tells case apart");
      return;
    }
    const lowerSchema = JSON.stringify(schemaFor("restaurants"));
    ["skills", ".claude/skills"].forEach((parent) =>
      writeFileSync(path.join(workdir, parent === "skills" ? "data" : "", parent, "Restaurants", "schema.json"), lowerSchema),
    );
    const requested = await loadCollection("restaurants", { workspaceRoot: workdir });
    assert.ok(requested !== null);
    const result = await deleteCollection(requested, { workspaceRoot: workdir });
    assert.equal(result.kind, "ok");
  });

  it("refuses, removing nothing, a delete that would clear a set-aside copy holding another spelling's skill, on a volume that tells case apart", async (ctx) => {
    const collection = seedCollection("restaurants", "project");
    const skills = path.join(workdir, "data", "skills");
    if (existsSync(path.join(skills, "RESTAURANTS"))) {
      ctx.skip("this volume ignores case");
      return;
    }
    symlinkSync(path.join(skills, "restaurants"), path.join(skills, "Restaurants"), "junction");
    const notes = path.join(skills, ".mulmoclaude-previous-restaurants.0e0e0e0e-0000-4000-8000-000000000000", "notes");
    mkdirSync(notes, { recursive: true });
    writeFileSync(path.join(notes, "SKILL.md"), "# notes");
    symlinkSync(notes, path.join(path.dirname(collection.skillDir), "Restaurants"), "junction");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.ok(existsSync(path.join(notes, "SKILL.md")));
  });

  it("refuses, removing nothing, when the copy it would archive is a link into what it removes", async () => {
    const collection = seedCollection("restaurants", "project");
    const staging = path.join(workdir, "data", "skills", "restaurants");
    rmSync(staging, { recursive: true, force: true });
    symlinkSync(collection.skillDir, staging, "junction");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.ok(existsSync(path.join(collection.skillDir, "SKILL.md")));
  });

  it("refuses, removing nothing, when a copy left aside by an interrupted import is a link into what it removes", async () => {
    const collection = seedCollection("restaurants", "project");
    const staging = path.join(workdir, "data", "skills", "restaurants");
    rmSync(staging, { recursive: true, force: true });
    symlinkSync(
      collection.skillDir,
      path.join(workdir, "data", "skills", ".mulmoclaude-previous-restaurants.0e0e0e0e-0000-4000-8000-000000000000"),
      "junction",
    );
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.ok(existsSync(path.join(collection.skillDir, "SKILL.md")));
  });

  it("refuses, removing nothing, when a folder it removes holds another collection's records", async () => {
    const collection = seedCollection("restaurants", "project");
    const books = path.join(workdir, ".claude", "skills", "books");
    mkdirSync(books, { recursive: true });
    writeFileSync(
      path.join(books, "schema.json"),
      JSON.stringify({ ...schemaFor("books"), dataPath: "data/skills/.mulmoclaude-previous-restaurants.0e0e0e0e-0000-4000-8000-000000000000" }),
    );
    writeFileSync(path.join(books, "SKILL.md"), "# books");
    const records = path.join(workdir, "data", "skills", ".mulmoclaude-previous-restaurants.0e0e0e0e-0000-4000-8000-000000000000");
    mkdirSync(records, { recursive: true });
    writeFileSync(path.join(records, "b.json"), "{}");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.ok(existsSync(path.join(records, "b.json")));
  });

  it("refuses, removing nothing, when another collection keeps its records in the same database", async () => {
    const collection = seedCollection("restaurants", "project");
    const books = path.join(workdir, ".claude", "skills", "books");
    mkdirSync(books, { recursive: true });
    const { dataPath: __dropped, ...bookSchema } = schemaFor("books");
    writeFileSync(path.join(books, "schema.json"), JSON.stringify({ ...bookSchema, storage: { type: "sqlite", path: "data/shared.db" } }));
    writeFileSync(path.join(books, "SKILL.md"), "# books");
    const storageFile = path.join(workdir, "data", "shared.db");
    writeFileSync(storageFile, "rows");
    const result = await deleteCollection({ ...collection, storageFile }, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.equal(readFileSync(storageFile, "utf-8"), "rows");
  });

  it("refuses, removing nothing, when the database is a link into what it removes", { skip: process.platform === "win32" }, async () => {
    const collection = seedCollection("restaurants", "project");
    const database = path.join(collection.dataDir, "real.db");
    writeFileSync(database, "rows");
    const storageFile = path.join(workdir, "data", "restaurants.db");
    symlinkSync(database, storageFile);
    const result = await deleteCollection({ ...collection, storageFile }, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.equal(readFileSync(database, "utf-8"), "rows");
  });

  it("refuses, removing nothing, when the records folder is a link to nothing", async () => {
    const collection = seedCollection("restaurants", "project");
    rmSync(collection.dataDir, { recursive: true, force: true });
    symlinkSync(path.join(workdir, "nowhere"), collection.dataDir, "junction");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "overlaps");
    assert.ok(existsSync(path.join(collection.skillDir, "SKILL.md")));
  });

  it("refuses a user-scope collection (read-only) and leaves it intact", async () => {
    const collection = seedCollection("restaurants", "user");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "user-scope");
    assert.equal(existsSync(path.join(workdir, "data", "skills", "restaurants")), true, "staging must survive a refused delete");
  });

  it("refuses a preset (mc-*) collection and leaves it intact", async () => {
    const collection = seedCollection("mc-invoice", "project");
    const result = await deleteCollection(collection, { workspaceRoot: workdir });
    assert.equal(result.kind, "preset");
    assert.equal(existsSync(path.join(workdir, ".claude", "skills", "mc-invoice")), true, "mirror must survive a refused delete");
  });

  it("deletes an imported collection whose dataPath lives under data/collections/<slug>/", async () => {
    // Regression: registry-imported collections have their dataPath
    // normalized to `data/collections/<slug>/items` (see
    // `normalizedDataPath` in importCollection.ts), not the authored
    // default `data/<slug>/items`. The safety check used to only accept
    // `data/<slug>/`, so importing-then-deleting always failed with
    // "unsafe-data-path". Both per-slug subtrees are equally per-collection.
    const slug = "movies-2";
    const stagingDir = path.join(workdir, "data", "skills", slug);
    const skillDir = path.join(workdir, ".claude", "skills", slug);
    const dataDir = path.join(workdir, "data", "collections", slug, "items");
    for (const dir of [stagingDir, skillDir, dataDir]) mkdirSync(dir, { recursive: true });
    const importedSchema: CollectionSchema = {
      title: "Movies",
      icon: "movie",
      dataPath: `data/collections/${slug}/items`,
      primaryKey: "id",
      fields: { id: { type: "string", label: "ID", primary: true } },
    };
    for (const dir of [stagingDir, skillDir]) {
      writeFileSync(path.join(dir, "schema.json"), JSON.stringify(importedSchema));
      writeFileSync(path.join(dir, "SKILL.md"), `# ${slug}`);
    }
    writeFileSync(path.join(dataDir, "casino-royale.json"), JSON.stringify({ id: "casino-royale" }));
    const collection: LoadedCollection = { slug, source: "project", schema: importedSchema, dataDir, skillDir };

    const result = await deleteCollection(collection, { workspaceRoot: workdir, dateStamp: "2026-06-28" });
    assert.equal(result.kind, "ok", `expected ok, got ${result.kind}`);

    // All three sources are gone — staging, mirror, records.
    assert.equal(existsSync(stagingDir), false, "staging skill remains");
    assert.equal(existsSync(skillDir), false, "active mirror remains");
    assert.equal(existsSync(dataDir), false, "records remain");
    assert.equal(existsSync(path.join(workdir, "data", "collections", slug)), false, "empty parent of records remains");

    if (result.kind === "ok") {
      const archiveDir = path.join(workdir, result.archivePath);
      assert.ok(existsSync(path.join(archiveDir, "skill", "schema.json")), "archived schema.json missing");
      assert.ok(existsSync(path.join(archiveDir, "records", "casino-royale.json")), "archived record missing");
    }
  });

  it("refuses a dataDir outside the per-collection subtree and deletes nothing", async () => {
    // A hostile/malformed schema points dataPath at the shared `data`
    // root, so loadCollection would resolve dataDir to <workdir>/data; a
    // recursive delete there would wipe every collection. The guard
    // validates the RESOLVED dataDir (not the schema string) and must
    // refuse BEFORE any archive/removal runs.
    const collection = seedCollection("restaurants", "project");
    const hostile: LoadedCollection = {
      ...collection,
      schema: { ...collection.schema, dataPath: "data" },
      dataDir: path.join(workdir, "data"),
    };
    const result = await deleteCollection(hostile, { workspaceRoot: workdir });
    assert.equal(result.kind, "unsafe-data-path");
    assert.equal(existsSync(path.join(workdir, "data", "skills", "restaurants")), true, "staging must survive");
    assert.equal(existsSync(path.join(workdir, ".claude", "skills", "restaurants")), true, "mirror must survive");
    assert.equal(existsSync(path.join(workdir, "data", "restaurants", "items")), true, "records must survive");
    assert.equal(existsSync(path.join(workdir, "archive")), false, "no archive should be written on refusal");
  });
});

describe("deleteCollection — storage (sqlite) collections", () => {
  /** Seed a sqlite-backed collection: skill files + a REAL db (written
   *  through the store) at data/<slug>/records.db, plus fake sidecar files
   *  so their removal is observable. */
  function seedStorageCollection(slug: string): LoadedCollection {
    const schema = {
      title: "Orders DB",
      icon: "receipt_long",
      storage: { type: "sqlite", path: `data/${slug}/records.db` },
      primaryKey: "id",
      fields: { id: { type: "string", label: "ID", primary: true } },
    } as unknown as CollectionSchema;
    const stagingDir = path.join(workdir, "data", "skills", slug);
    const skillDir = path.join(workdir, ".claude", "skills", slug);
    const dataDir = path.join(workdir, "data", "collections", slug, "items");
    for (const dir of [stagingDir, skillDir, dataDir]) mkdirSync(dir, { recursive: true });
    for (const dir of [stagingDir, skillDir]) {
      writeFileSync(path.join(dir, "schema.json"), JSON.stringify(schema));
      writeFileSync(path.join(dir, "SKILL.md"), `# ${slug}`);
    }
    const storageFile = path.join(workdir, "data", slug, "records.db");
    return { slug, source: "project" as CollectionSource, schema, dataDir, skillDir, storageFile } as LoadedCollection;
  }

  it("archives the db (checkpointed), removes the live file + sidecars, and writes storage restore steps", async () => {
    const collection = seedStorageCollection("ordersdb");
    const store = storeFor(collection, { workspaceRoot: workdir });
    assert.ok(store.write);
    assert.equal((await store.write("o1", { id: "o1" })).kind, "ok");
    assert.equal((await store.write("o2", { id: "o2" })).kind, "ok");
    const storageFile = collection.storageFile as string;
    // Observable sidecars: gone after delete whether or not the checkpoint ran.
    writeFileSync(`${storageFile}-wal`, "sidecar");
    writeFileSync(`${storageFile}-journal`, "sidecar");

    const result = await deleteCollection(collection, { workspaceRoot: workdir, dateStamp: "2026-07-19" });
    assert.equal(result.kind, "ok");
    if (result.kind !== "ok") return;

    const archiveDir = path.join(workdir, result.archivePath);
    // The db is archived under its basename and holds every committed record
    // (the pre-archive checkpoint folds WAL pages into the main file).
    const archivedDb = path.join(archiveDir, "records.db");
    assert.ok(existsSync(archivedDb), "archived db must exist");
    const archived = { ...collection, storageFile: archivedDb } as LoadedCollection;
    const rows = await storeFor(archived, { workspaceRoot: workdir }).list();
    assert.deepEqual(rows.map((row) => row.id).sort(), ["o1", "o2"]);

    // Live db + sidecars are gone; RESTORE.md tells how to bring it back.
    assert.equal(existsSync(storageFile), false);
    assert.equal(existsSync(`${storageFile}-wal`), false);
    assert.equal(existsSync(`${storageFile}-journal`), false);
    const restore = readFileSync(path.join(archiveDir, "RESTORE.md"), "utf-8");
    assert.ok(restore.includes("records.db"), "RESTORE.md must name the archived db file");
    assert.ok(restore.includes(`data/ordersdb/records.db`), "RESTORE.md must point at storage.path");
    assert.ok(restore.includes("(storage)"), "summary line must mark the storage backend");
  });
});

// #2550. The retrieval cursor lives in a SHARED dir outside every
// per-collection location, so nothing else would remove it. Left behind, a
// collection recreated under the same slug inherits `lastFetchedAt` and skips
// its initial fetch — it just sits empty until the next scheduled tick.
describe("deleteCollection — ingest state", () => {
  function seedIngestState(slug: string): string {
    const stateDir = path.join(workdir, "data", "ingest-state");
    mkdirSync(stateDir, { recursive: true });
    const stateFile = path.join(stateDir, `${slug}.json`);
    writeFileSync(stateFile, JSON.stringify({ slug, lastFetchedAt: "2026-07-01T00:00:00.000Z", cursor: { etag: "abc" }, consecutiveFailures: 3 }));
    return stateFile;
  }

  it("removes the collection's ingest state", async () => {
    const collection = seedCollection("daily-news", "project");
    const stateFile = seedIngestState("daily-news");

    const result = await deleteCollection(collection, { workspaceRoot: workdir, dateStamp: "2026-07-25" });

    assert.equal(result.kind, "ok");
    assert.equal(existsSync(stateFile), false, "ingest state survived the delete");
  });

  it("leaves another collection's ingest state alone", async () => {
    const collection = seedCollection("daily-news", "project");
    const otherState = seedIngestState("weekly-digest");

    await deleteCollection(collection, { workspaceRoot: workdir, dateStamp: "2026-07-25" });

    assert.equal(existsSync(otherState), true, "deleted the wrong collection's ingest state");
  });

  it("succeeds when there is no ingest state to remove", async () => {
    const collection = seedCollection("restaurants", "project");

    const result = await deleteCollection(collection, { workspaceRoot: workdir, dateStamp: "2026-07-25" });

    assert.equal(result.kind, "ok");
  });

  // Deliberate: the archive exists to restore user data, and restoring a stale
  // cursor would reintroduce the bug this delete is fixing.
  it("does NOT archive the ingest state", async () => {
    const collection = seedCollection("daily-news", "project");
    seedIngestState("daily-news");

    const result = await deleteCollection(collection, { workspaceRoot: workdir, dateStamp: "2026-07-25" });

    assert.equal(result.kind, "ok");
    if (result.kind !== "ok") return;
    assert.equal(existsSync(path.join(workdir, result.archivePath, "daily-news.json")), false);
  });
});
