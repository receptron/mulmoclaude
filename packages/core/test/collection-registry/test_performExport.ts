import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import nodeFs, { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import fsPromises from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { configureCollectionHost, withCollectionChange } from "../../src/collection/server/index.ts";
import { performExport } from "../../src/collection/registry/server/performExport.ts";

// Most tests run with no installed-skills folder; one names it.
const staging: { relative: string | null } = { relative: null };

configureCollectionHost({
  workspaceRoot: null,
  log: { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} },
  paths: {
    userSkillsDir: () => null,
    projectSkillsDir: (root) => path.join(root, ".claude", "skills"),
    feedsRoot: (root) => path.join(root, "data", "feeds"),
    skillsStagingDir: (root) => (staging.relative === null ? null : path.join(root, staging.relative)),
    archiveDir: "data/archive",
    collectionsRegistriesConfig: (root) => path.join(root, "config", "collections-registries.json"),
  },
  isPresetSlug: () => false,
});

const LONGER_THAN_AN_EXPORT_MS = 300;
// One past the longest file-name component the file systems a workspace lives on allow.
const NAME_TOO_LONG = 256;
const LIST_ONLY = 0o444;
const OWNER_ALL = 0o700;

const schemaTitled = (title: string): string =>
  JSON.stringify({ title, icon: "movie", primaryKey: "id", dataPath: "data/movies/items", fields: { id: { type: "string", label: "Id", primary: true } } });

describe("performExport", () => {
  const place = { root: "", skillDir: "" };

  beforeEach(() => {
    place.root = mkdtempSync(path.join(tmpdir(), "mc-perform-export-"));
    place.skillDir = path.join(place.root, ".claude", "skills", "movies");
    mkdirSync(place.skillDir, { recursive: true });
    writeFileSync(path.join(place.skillDir, "SKILL.md"), "---\nname: movies\ndescription: x\n---\n# Movies");
    writeFileSync(path.join(place.skillDir, "schema.json"), schemaTitled("First"));
  });
  afterEach(() => rmSync(place.root, { recursive: true, force: true }));

  describe("while file descriptors run out", () => {
    const besideExport = "data/registry-export/isamu/.mulmoclaude-previous-movies.0e0e0e0e-0000-4000-8000-000000000000/items";
    const exportMovies = () => performExport("movies", { author: "isamu", license: "MIT", includeSeed: false }, place.root);
    const outOfDescriptors = (): never => {
      throw Object.assign(new Error("too many open files"), { code: "EMFILE" });
    };

    beforeEach(async () => {
      const booksDir = path.join(place.root, ".claude", "skills", "books");
      mkdirSync(booksDir, { recursive: true });
      writeFileSync(
        path.join(booksDir, "schema.json"),
        JSON.stringify({
          title: "Books",
          icon: "book",
          primaryKey: "id",
          dataPath: besideExport,
          fields: { id: { type: "string", label: "Id", primary: true } },
        }),
      );
      mkdirSync(path.join(place.root, besideExport), { recursive: true });
      writeFileSync(path.join(place.root, besideExport, "only.json"), "{}");
      const control = await exportMovies();
      assert.equal(control.ok ? 0 : control.status, 409);
    });

    it("refuses, keeping it, when the active skills folder cannot be listed once", async (ctx) => {
      const skillsRoot = path.join(place.root, ".claude", "skills");
      const listFolder = fsPromises.readdir;
      const failed: string[] = [];
      ctx.mock.method(fsPromises, "readdir", async (...args: Parameters<typeof listFolder>) => {
        if (args[0] !== skillsRoot || failed.length > 0) return listFolder(...args);
        failed.push(skillsRoot);
        return outOfDescriptors();
      });
      syncBuiltinESMExports();
      try {
        await assert.rejects(exportMovies(), /too many open files/);
      } finally {
        ctx.mock.restoreAll();
        syncBuiltinESMExports();
      }
      assert.equal(existsSync(path.join(place.root, besideExport, "only.json")), true);
    });

    it("refuses, keeping it, when the folder set aside for the export cannot be resolved", async () => {
      const resolve = nodeFs.realpathSync;
      const resolveNative = nodeFs.realpathSync.native;
      const setAside = (target: unknown): boolean => String(target).endsWith(".mulmoclaude-previous-movies.0e0e0e0e-0000-4000-8000-000000000000");
      const failing = Object.assign((...args: Parameters<typeof resolve>) => (setAside(args[0]) ? outOfDescriptors() : resolve(...args)), {
        native: (...args: Parameters<typeof resolveNative>) => (setAside(args[0]) ? outOfDescriptors() : resolveNative(...args)),
      });
      Reflect.set(nodeFs, "realpathSync", failing);
      syncBuiltinESMExports();
      try {
        await assert.rejects(exportMovies(), /too many open files/);
      } finally {
        Reflect.set(nodeFs, "realpathSync", resolve);
        syncBuiltinESMExports();
      }
      assert.equal(existsSync(path.join(place.root, besideExport, "only.json")), true);
    });
  });

  it("refuses, keeping it, an export whose folder holds the collection's database", async () => {
    const outDir = path.join(place.root, "data", "registry-export", "isamu", "movies");
    const schema = {
      title: "Db",
      icon: "db",
      primaryKey: "id",
      storage: { type: "sqlite", path: "data/registry-export/isamu/movies/records.db" },
      fields: { id: { type: "string", label: "Id", primary: true } },
    };
    writeFileSync(path.join(place.skillDir, "schema.json"), JSON.stringify(schema));
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, "records.db"), "");
    const exported = await performExport("movies", { author: "isamu", license: "MIT", includeSeed: false }, place.root);
    assert.equal(exported.ok ? 0 : exported.status, 409);
    assert.ok(existsSync(path.join(outDir, "records.db")));
  });

  it("exports while another skill is a link to itself", { skip: process.platform === "win32" }, async () => {
    symlinkSync("loop", path.join(path.dirname(place.skillDir), "loop"));
    const exported = await performExport("movies", { author: "isamu", license: "MIT", includeSeed: false }, place.root);
    assert.equal(exported.ok, true);
  });

  it("exports when a file stands where the installed-skills folder would be", async () => {
    mkdirSync(path.join(place.root, "data"), { recursive: true });
    writeFileSync(path.join(place.root, "data", "skills"), "not a folder");
    staging.relative = path.join("data", "skills");
    try {
      const exported = await performExport("movies", { author: "isamu", license: "MIT", includeSeed: false }, place.root);
      assert.equal(exported.ok, true);
    } finally {
      staging.relative = null;
    }
  });

  it("refuses, keeping them, an export whose folder holds another collection's records", async () => {
    const outDir = path.join(place.root, "data", "registry-export", "isamu", "movies");
    const books = path.join(place.root, ".claude", "skills", "books");
    mkdirSync(books, { recursive: true });
    const schema = {
      title: "Books",
      icon: "book",
      primaryKey: "id",
      dataPath: "data/registry-export/isamu/movies/items",
      fields: { id: { type: "string", label: "Id", primary: true } },
    };
    writeFileSync(path.join(books, "schema.json"), JSON.stringify(schema));
    writeFileSync(path.join(books, "SKILL.md"), "---\nname: books\ndescription: x\n---\n# Books");
    mkdirSync(path.join(outDir, "items"), { recursive: true });
    writeFileSync(path.join(outDir, "items", "b.json"), "{}");
    const exported = await performExport("movies", { author: "isamu", license: "MIT", includeSeed: false }, place.root);
    assert.equal(exported.ok ? 0 : exported.status, 409);
    assert.ok(existsSync(path.join(outDir, "items", "b.json")));
  });

  it("refuses, keeping it, an export whose folder holds a skill that is not a collection", async () => {
    const outDir = path.join(place.root, "data", "registry-export", "isamu", "movies");
    const notes = path.join(outDir, "notes");
    mkdirSync(notes, { recursive: true });
    writeFileSync(path.join(notes, "SKILL.md"), "---\nname: notes\ndescription: x\n---\n# Notes");
    symlinkSync(notes, path.join(place.root, ".claude", "skills", "notes"), "junction");
    const exported = await performExport("movies", { author: "isamu", license: "MIT", includeSeed: false }, place.root);
    assert.equal(exported.ok ? 0 : exported.status, 409);
    assert.ok(existsSync(path.join(notes, "SKILL.md")));
  });

  it("refuses, keeping the way to them, an export whose folder holds a link to another collection's records", async () => {
    const outDir = path.join(place.root, "data", "registry-export", "isamu", "movies");
    const books = path.join(place.root, ".claude", "skills", "books");
    mkdirSync(books, { recursive: true });
    const schema = {
      title: "Books",
      icon: "book",
      primaryKey: "id",
      dataPath: "data/registry-export/isamu/movies/items",
      fields: { id: { type: "string", label: "Id", primary: true } },
    };
    writeFileSync(path.join(books, "schema.json"), JSON.stringify(schema));
    writeFileSync(path.join(books, "SKILL.md"), "---\nname: books\ndescription: x\n---\n# Books");
    const records = path.join(place.root, "data", "books", "items");
    mkdirSync(records, { recursive: true });
    writeFileSync(path.join(records, "a.json"), "{}");
    mkdirSync(outDir, { recursive: true });
    symlinkSync(records, path.join(outDir, "items"), "junction");
    const exported = await performExport("movies", { author: "isamu", license: "MIT", includeSeed: false }, place.root);
    assert.equal(exported.ok ? 0 : exported.status, 409);
    assert.ok(existsSync(path.join(outDir, "items", "a.json")));
  });

  it("keeps the folder an export's link leads into, at the name an earlier version filled", async () => {
    const outDir = path.join(place.root, "data", "registry-export", "isamu", "movies");
    const copy = path.join(path.dirname(outDir), ".mulmoclaude-replacing-movies");
    mkdirSync(copy, { recursive: true });
    writeFileSync(path.join(copy, "SKILL.md"), "only copy");
    symlinkSync(copy, outDir, "junction");
    const exported = await performExport("movies", { author: "isamu", license: "MIT", includeSeed: false }, place.root);
    assert.equal(exported.ok, true, JSON.stringify(exported));
    assert.equal(readFileSync(path.join(copy, "SKILL.md"), "utf-8"), "only copy");
  });

  it("keeps a folder beside the export at a name no swap gives, and publishes", async () => {
    const beside = path.join(place.root, "data", "registry-export", "isamu", ".mulmoclaude-previous-movies");
    mkdirSync(beside, { recursive: true });
    writeFileSync(path.join(beside, "draft.txt"), "draft");
    const exported = await performExport("movies", { author: "isamu", license: "MIT", includeSeed: false }, place.root);
    assert.equal(exported.ok, true, JSON.stringify(exported));
    assert.equal(readFileSync(path.join(beside, "draft.txt"), "utf-8"), "draft");
  });

  it("reads the collection only once it holds the collection lock, so meta and schema agree", async () => {
    // Handed out in an object: returned as is, the export would be awaited inside the lock it waits for.
    const queued = await withCollectionChange(place.root, async () => {
      const waiting = performExport("movies", { author: "isamu", license: "MIT", includeSeed: false }, place.root);
      // Long enough for an export that did not wait to have read the collection and finished.
      await new Promise((resolve) => setTimeout(resolve, LONGER_THAN_AN_EXPORT_MS));
      writeFileSync(path.join(place.skillDir, "schema.json"), schemaTitled("Second"));
      return { waiting };
    });
    const exported = await queued.waiting;
    assert.ok(exported.ok);
    const outDir = path.join(place.root, "data", "registry-export", "isamu", "movies");
    assert.match(readFileSync(path.join(outDir, "meta.json"), "utf-8"), /"title": "Second"/);
  });
});

describe("performExport of a feed, while the active skills folder cannot be reached", () => {
  const feedSchema = {
    title: "News",
    primaryKey: "id",
    fields: { id: { type: "string", label: "ID", primary: true } },
    ingest: { kind: "rss", url: "https://example.com/feed.xml", schedule: "hourly", idFrom: "guid", map: { id: "guid" } },
  };
  const layouts: { what: string; make: (root: string) => void; skip: boolean; undo?: (root: string) => void }[] = [
    { what: ".claude is a link leading nowhere", make: (root) => symlinkSync(path.join(root, "gone"), path.join(root, ".claude"), "junction"), skip: false },
    { what: ".claude is a link to itself", make: (root) => symlinkSync(".claude", path.join(root, ".claude")), skip: process.platform === "win32" },
    { what: ".claude is a file", make: (root) => writeFileSync(path.join(root, ".claude"), "x"), skip: false },
    {
      what: ".claude/skills is a link to itself",
      make: (root) => {
        mkdirSync(path.join(root, ".claude"));
        symlinkSync("skills", path.join(root, ".claude", "skills"));
      },
      skip: process.platform === "win32",
    },
    {
      what: ".claude/skills is a link to a name too long to exist",
      make: (root) => {
        mkdirSync(path.join(root, ".claude"));
        symlinkSync("x".repeat(NAME_TOO_LONG), path.join(root, ".claude", "skills"));
      },
      skip: process.platform === "win32",
    },
    {
      what: ".claude/skills is a file",
      make: (root) => {
        mkdirSync(path.join(root, ".claude"));
        writeFileSync(path.join(root, ".claude", "skills"), "x");
      },
      skip: false,
    },
  ];
  layouts.push({
    what: ".claude/skills is an empty folder that can be listed but not entered",
    make: (root) => {
      mkdirSync(path.join(root, ".claude", "skills"), { recursive: true });
      chmodSync(path.join(root, ".claude", "skills"), LIST_ONLY);
    },
    undo: (root) => chmodSync(path.join(root, ".claude", "skills"), OWNER_ALL),
    // Read-only folders stop neither Windows nor a root user.
    skip: process.platform === "win32" || process.getuid?.() === 0,
  });
  layouts.push({
    what: ".claude/skills holds another skill and can be listed but not entered",
    make: (root) => {
      mkdirSync(path.join(root, ".claude", "skills", "notes"), { recursive: true });
      chmodSync(path.join(root, ".claude", "skills"), LIST_ONLY);
    },
    undo: (root) => chmodSync(path.join(root, ".claude", "skills"), OWNER_ALL),
    // Read-only folders stop neither Windows nor a root user.
    skip: process.platform === "win32" || process.getuid?.() === 0,
  });
  it(
    "refuses, keeping it, an export beside a link that cannot be looked at in a folder that can be listed but not entered",
    {
      skip: process.platform === "win32" || process.getuid?.() === 0,
    },
    async () => {
      const root = mkdtempSync(path.join(tmpdir(), "mc-perform-export-feed-"));
      const skills = path.join(root, ".claude", "skills");
      const onlyCopy = path.join(root, "data", "registry-export", "isamu", ".mulmoclaude-replacing-news", "notes");
      try {
        const feedDir = path.join(root, "data", "feeds", "news");
        mkdirSync(feedDir, { recursive: true });
        writeFileSync(path.join(feedDir, "SKILL.md"), "---\nname: news\ndescription: x\n---\n# News");
        writeFileSync(path.join(feedDir, "schema.json"), JSON.stringify(feedSchema));
        mkdirSync(onlyCopy, { recursive: true });
        writeFileSync(path.join(onlyCopy, "SKILL.md"), "only copy");
        mkdirSync(skills, { recursive: true });
        symlinkSync(onlyCopy, path.join(skills, "notes"));
        chmodSync(skills, LIST_ONLY);
        await assert.rejects(performExport("news", { author: "isamu", license: "MIT", includeSeed: false }, root), /may be a link/);
        chmodSync(skills, OWNER_ALL);
        assert.equal(readFileSync(path.join(onlyCopy, "SKILL.md"), "utf-8"), "only copy");
      } finally {
        chmodSync(skills, OWNER_ALL);
        rmSync(root, { recursive: true, force: true });
      }
    },
  );

  layouts.forEach(({ what, make, skip, undo }) => {
    it(`exports when ${what}`, { skip }, async () => {
      const root = mkdtempSync(path.join(tmpdir(), "mc-perform-export-feed-"));
      try {
        const feedDir = path.join(root, "data", "feeds", "news");
        mkdirSync(feedDir, { recursive: true });
        writeFileSync(path.join(feedDir, "SKILL.md"), "---\nname: news\ndescription: x\n---\n# News");
        writeFileSync(path.join(feedDir, "schema.json"), JSON.stringify(feedSchema));
        make(root);
        // Twice: the second replaces the export the first made.
        const first = await performExport("news", { author: "isamu", license: "MIT", includeSeed: false }, root);
        assert.equal(first.ok, true, JSON.stringify(first));
        const second = await performExport("news", { author: "isamu", license: "MIT", includeSeed: false }, root);
        assert.equal(second.ok, true, JSON.stringify(second));
      } finally {
        undo?.(root);
        rmSync(root, { recursive: true, force: true });
      }
    });
  });
});
