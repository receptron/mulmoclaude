import { describe, it, beforeEach, afterEach } from "node:test";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readdirSync, renameSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import path from "node:path";
import { isErrorWithCode } from "@mulmoclaude/common";
import { tmpdir } from "node:os";

import {
  writeImportedCollection,
  claudeSkillDir,
  createSeedRecord,
  dataSkillDir,
  hasNonDirAncestor,
} from "../../src/collection/registry/server/importWriter.ts";
import { collectionChangeCount, configureCollectionHost } from "../../src/collection/server/index.ts";
import type { RegistryEntry } from "../../src/collection/registry/registryIndex.ts";
import { livePlaces } from "../../src/collection/server/livePlaces.ts";

// The import writer asks the host where a skill is INSTALLED in this root —
// the staging tree when there is one, the active skill dir when there is not —
// so it needs a host binding like the rest of the engine. This one describes
// the standard staged layout, which is what every case below assumes.
configureCollectionHost({
  workspaceRoot: null,
  log: { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} },
  paths: {
    userSkillsDir: () => path.join(tmpdir(), "iw-user-skills-empty"),
    projectSkillsDir: (root) => path.join(root, ".claude", "skills"),
    feedsRoot: (root) => path.join(root, "data", "feeds"),
    skillsStagingDir: (root) => path.join(root, "data", "skills"),
    archiveDir: "data/archive",
    collectionsRegistriesConfig: (root) => path.join(root, "config", "collections-registries.json"),
  },
  isPresetSlug: () => false,
});

// `registryName` is the short label the multi-registry refactor passes through
// (`"official"` for receptron/mulmoclaude-collections, otherwise the user's
// config entry name). The test exercises `writeImportedCollection` which is
// agnostic to the value — pin it to "official" to mirror what production
// passes in, since the entry fixture below also carries `registryName: "official"`.
const REGISTRY = "official";

const entry: RegistryEntry = {
  id: "isamu/movies",
  author: "isamu",
  slug: "movies",
  title: "映画リスト",
  icon: "movie",
  description: "d",
  version: "1.0.0",
  tags: [],
  license: "MIT",
  fieldCount: 2,
  views: [],
  hasSeed: true,
  seedCount: 1,
  path: "collections/isamu/movies",
  contentSha: "abc123",
  registryName: "official",
};

function validSchema(): Record<string, unknown> {
  return {
    title: "映画リスト",
    icon: "movie",
    dataPath: "data/movies/items",
    primaryKey: "id",
    fields: {
      id: { type: "string", label: "ID", primary: true },
      title: { type: "string", label: "Title" },
    },
  };
}

function makeBundle(overrides: Record<string, string> = {}): Map<string, string> {
  return new Map(
    Object.entries({
      "SKILL.md": "---\nname: movies\ndescription: x\n---\n# Movies",
      "schema.json": JSON.stringify(validSchema()),
      "meta.json": JSON.stringify({ author: "isamu", slug: "movies", version: "1.0.0", title: "映画リスト", description: "d", license: "MIT" }),
      "views/cinema.html": "<!doctype html><html></html>",
      "seed/items/a.json": JSON.stringify({ id: "a", title: "A" }),
      ...overrides,
    }),
  );
}

// `data/skills/<slug>/` is the source-of-truth after the refactor (#1839) —
// both authored and imported collections live here. Tests pin BOTH this and
// the `.claude/skills/<slug>/` mirror to lock the new dual-write contract.
// Path helpers come from the same `@mulmoclaude/core/skill-bridge` package
// the writer uses (re-exported by importWriter), so tests never hardcode the
// `data/skills` / `.claude/skills` segments themselves.
const READ_ONLY_DIR = 0o500;
const WRITABLE_DIR = 0o755;
// Read-only folders stop neither Windows nor a root user.
const CANNOT_LOCK_FOLDERS = process.platform === "win32" || process.getuid?.() === 0;
const sourceDir = (root: string, slug = "movies") => dataSkillDir(root, slug);
const mirrorDir = (root: string, slug = "movies") => claudeSkillDir(root, slug);
const seedFile = (root: string, slug = "movies") => path.join(root, "data", "collections", slug, "items", "a.json");

const IS_WINDOWS = process.platform === "win32";
// One past the longest file-name component the file systems a workspace lives on allow.
const NAME_TOO_LONG = 256;

describe("writeImportedCollection", () => {
  let wsRoot: string;
  beforeEach(() => {
    wsRoot = mkdtempSync(path.join(tmpdir(), "mc-import-"));
  });
  afterEach(() => {
    rmSync(wsRoot, { recursive: true, force: true });
  });

  it("installs the bundle to data/skills, mirrors the allowlisted set to .claude/skills, normalizes dataPath, materializes seed, writes provenance", async () => {
    const result = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "2026-06-27T00:00:00Z" });
    assert.ok(result.ok);
    assert.equal(result.localSlug, "movies");
    assert.equal(result.updated, false);
    assert.equal(result.seedWritten, 1);
    assert.equal(result.seedSkipped, false);

    // SOURCE — data/skills/<slug>/: the full bundle minus seed/ lands here.
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "SKILL.md")), "SKILL.md in source");
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "schema.json")), "schema.json in source");
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "meta.json")), "meta.json in source (host bookkeeping)");
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "views", "cinema.html")), "custom view in source");
    assert.ok(!existsSync(path.join(sourceDir(wsRoot), "seed")), "seed must not land in the skill dir");

    // MIRROR — .claude/skills/<slug>/: only the bridge allowlist
    // (SKILL.md / schema.json / templates/<safe>) crosses. meta.json, views/,
    // and .origin.json deliberately stay source-side.
    assert.ok(existsSync(path.join(mirrorDir(wsRoot), "SKILL.md")), "SKILL.md mirrored");
    assert.ok(existsSync(path.join(mirrorDir(wsRoot), "schema.json")), "schema.json mirrored");
    assert.ok(!existsSync(path.join(mirrorDir(wsRoot), "meta.json")), "meta.json is host bookkeeping — not mirrored");
    assert.ok(!existsSync(path.join(mirrorDir(wsRoot), "views")), "views/ stays source-side — host serves from data/skills");
    assert.ok(!existsSync(path.join(mirrorDir(wsRoot), ".origin.json")), ".origin.json is host bookkeeping — not mirrored");

    // dataPath is host-owned (R3), not the upstream value.
    const sourceSchema = JSON.parse(readFileSync(path.join(sourceDir(wsRoot), "schema.json"), "utf-8"));
    assert.equal(sourceSchema.dataPath, "data/collections/movies/items", "dataPath normalized in source");
    const mirroredSchema = JSON.parse(readFileSync(path.join(mirrorDir(wsRoot), "schema.json"), "utf-8"));
    assert.equal(mirroredSchema.dataPath, sourceSchema.dataPath, "mirror is a 1:1 copy");

    // Provenance — the imported-vs-authored marker — lives in source only.
    const origin = JSON.parse(readFileSync(path.join(sourceDir(wsRoot), ".origin.json"), "utf-8"));
    assert.equal(origin.registry, REGISTRY);
    assert.equal(origin.author, "isamu");
    assert.equal(origin.contentSha, "abc123");
    assert.equal(origin.importedAt, "2026-06-27T00:00:00Z");

    assert.ok(existsSync(seedFile(wsRoot)), "seed record materialized into dataPath");
  });

  it("mirrors template files (the bridge allowlist), not arbitrary nested dirs", async () => {
    // The bridge mirror is defined by isSafeActionTemplatePath:
    //   - `templates/<safe>` crosses
    //   - other dirs (views/, README.md, assets/) do not
    const bundle = makeBundle({
      "templates/invoice.md": "# Invoice template",
      "README.md": "# Notes",
      "assets/logo.png": "<binary>",
    });
    const result = await writeImportedCollection({ registry: REGISTRY, entry, bundle, workspaceRoot: wsRoot, nowIso: "t" });
    assert.ok(result.ok);

    // Source has everything from the bundle (minus seed).
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "templates", "invoice.md")));
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "README.md")));
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "assets", "logo.png")));

    // Mirror has only the allowlist.
    assert.ok(existsSync(path.join(mirrorDir(wsRoot), "templates", "invoice.md")), "templates/ mirrored");
    assert.ok(!existsSync(path.join(mirrorDir(wsRoot), "README.md")), "README.md not in bridge allowlist");
    assert.ok(!existsSync(path.join(mirrorDir(wsRoot), "assets")), "assets/ not in bridge allowlist");
  });

  it("treats a same-origin re-import as an update and skips seed when data exists", async () => {
    await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t1" });
    const again = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t2" });
    assert.ok(again.ok);
    assert.equal(again.updated, true);
    assert.equal(again.seedWritten, 0);
    assert.equal(again.seedSkipped, true, "existing dataPath → seed skipped");
  });

  it("renames to <slug>-2 when a different collection occupies the slug (and re-imports as an update)", async () => {
    // Pre-existing authored collection at data/skills/movies/ (no `.origin.json`).
    mkdirSync(sourceDir(wsRoot), { recursive: true });
    writeFileSync(path.join(sourceDir(wsRoot), "SKILL.md"), "someone else's collection");
    const result = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t" });
    assert.ok(result.ok);
    if (result.ok) {
      assert.equal(result.localSlug, "movies-2");
      assert.equal(result.updated, false, "a renamed fresh install is not an update");
    }
    // the user's own authored collection is untouched
    assert.equal(readFileSync(path.join(sourceDir(wsRoot), "SKILL.md"), "utf-8"), "someone else's collection");
    assert.ok(!existsSync(path.join(sourceDir(wsRoot), ".origin.json")), "authored collection has no .origin.json");
    // import lands under the renamed slug
    assert.ok(existsSync(path.join(sourceDir(wsRoot, "movies-2"), "SKILL.md")));
    assert.ok(existsSync(path.join(sourceDir(wsRoot, "movies-2"), ".origin.json")), "import has .origin.json (= user-vs-imported marker)");
    assert.ok(existsSync(path.join(mirrorDir(wsRoot, "movies-2"), "SKILL.md")), "imported skill also mirrors to .claude/skills");
    // schema + seed land under the renamed slug, not the original
    const renamedSchema = JSON.parse(readFileSync(path.join(sourceDir(wsRoot, "movies-2"), "schema.json"), "utf-8"));
    assert.equal(renamedSchema.dataPath, "data/collections/movies-2/items");
    assert.ok(existsSync(seedFile(wsRoot, "movies-2")), "seed materialized under movies-2");
    assert.ok(!existsSync(seedFile(wsRoot)), "no seed written under the original slug");
    // a second import reuses movies-2 (matching origin) as an update, not movies-3
    const again = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t2" });
    assert.ok(again.ok);
    if (again.ok) {
      assert.equal(again.localSlug, "movies-2");
      assert.equal(again.updated, true);
    }
  });

  it("re-imports into the existing renamed slug even after the original slug frees up", async () => {
    mkdirSync(sourceDir(wsRoot), { recursive: true });
    writeFileSync(path.join(sourceDir(wsRoot), "SKILL.md"), "someone else's collection");
    const first = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t1" });
    assert.ok(first.ok && first.localSlug === "movies-2");
    // the user deletes their own collection → the original slug frees up
    rmSync(sourceDir(wsRoot), { recursive: true, force: true });
    const again = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t2" });
    assert.ok(again.ok);
    if (again.ok) {
      assert.equal(again.localSlug, "movies-2", "updates the existing renamed install, not a fresh 'movies'");
      assert.equal(again.updated, true);
    }
    assert.ok(!existsSync(path.join(sourceDir(wsRoot), ".origin.json")), "no duplicate fresh install at the freed slug");
  });

  it("finds a free slug past several colliding installs", async () => {
    for (const slug of ["movies", "movies-2", "movies-3"]) {
      mkdirSync(sourceDir(wsRoot, slug), { recursive: true });
      writeFileSync(path.join(sourceDir(wsRoot, slug), "SKILL.md"), "a foreign collection");
    }
    const result = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t" });
    assert.ok(result.ok);
    if (result.ok) assert.equal(result.localSlug, "movies-4");
  });

  it("rejects an invalid schema with 422", async () => {
    const bundle = makeBundle({ "schema.json": JSON.stringify({ title: "x" }) });
    const result = await writeImportedCollection({ registry: REGISTRY, entry, bundle, workspaceRoot: wsRoot, nowIso: "t" });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 422);
  });

  it("rejects a bundle missing SKILL.md with 422 (no half-imported skill)", async () => {
    // The mirror step calls mirrorSkillWrite for SKILL.md unconditionally;
    // missing SKILL.md would throw inside the catch-all and return ok:true
    // for an unusable import unless we reject up front.
    const bundle = makeBundle();
    bundle.delete("SKILL.md");
    const result = await writeImportedCollection({ registry: REGISTRY, entry, bundle, workspaceRoot: wsRoot, nowIso: "t" });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 422);
      assert.match(result.error, /SKILL\.md/);
    }
    // Nothing landed on disk either side.
    assert.ok(!existsSync(sourceDir(wsRoot)), "no source dir written");
    assert.ok(!existsSync(mirrorDir(wsRoot)), "no mirror dir written");
  });

  it("walks past a slug whose mirror exists but source is absent (don't clobber a manual Claude skill)", async () => {
    // Pre-existing `.claude/skills/movies/` (e.g. installed by the Claude CLI
    // directly, or a legacy pre-refactor import). data/skills/movies/ is
    // absent. Without the mirror-also-absent check the writer would happily
    // pick `movies`, then `mirrorSkillDelete` would silently wipe the user's
    // skill (CodeRabbit review on #1839).
    mkdirSync(mirrorDir(wsRoot), { recursive: true });
    writeFileSync(path.join(mirrorDir(wsRoot), "SKILL.md"), "manually installed claude skill");
    const result = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t" });
    assert.ok(result.ok);
    if (result.ok) {
      assert.equal(result.localSlug, "movies-2", "skipped 'movies' because the mirror was taken");
    }
    // The manual skill is intact.
    assert.equal(readFileSync(path.join(mirrorDir(wsRoot), "SKILL.md"), "utf-8"), "manually installed claude skill");
  });

  it("does not blank the mirror dir as an intermediate state (write-then-prune ordering)", async () => {
    // Regression for the Codex finding on #1839: if mirrorToClaudeSkills had
    // delete-then-write ordering, a failure between delete and write would
    // leave `.claude/skills/<slug>/` empty. We can't easily inject a failure
    // in the writer here, but we CAN verify that after a successful re-import
    // the mirror's SKILL.md file inode never went to "absent + recreated"
    // unnecessarily — the prior install's files are overwritten via tmp+rename,
    // not deleted first. As a proxy, after a successful re-import the mirror
    // dir is non-empty across the whole operation (sampled before + after).
    await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t1" });
    assert.ok(existsSync(path.join(mirrorDir(wsRoot), "SKILL.md")), "mirror present after first import");
    await writeImportedCollection({
      registry: REGISTRY,
      entry,
      bundle: makeBundle({ "SKILL.md": "---\nname: movies\ndescription: y\n---\n# Movies v2" }),
      workspaceRoot: wsRoot,
      nowIso: "t2",
    });
    assert.ok(existsSync(path.join(mirrorDir(wsRoot), "SKILL.md")), "mirror present after re-import");
    assert.match(readFileSync(path.join(mirrorDir(wsRoot), "SKILL.md"), "utf-8"), /Movies v2/, "re-imported content lands in the mirror");
  });

  it("re-import removes files that dropped out of the manifest (source + mirror)", async () => {
    await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle({ "templates/old.md": "old" }), workspaceRoot: wsRoot, nowIso: "t1" });
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "templates", "old.md")), "template present after first install (source)");
    assert.ok(existsSync(path.join(mirrorDir(wsRoot), "templates", "old.md")), "template present after first install (mirror)");

    await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t2" });
    assert.ok(!existsSync(path.join(sourceDir(wsRoot), "templates", "old.md")), "stale source file removed on re-import");
    assert.ok(!existsSync(path.join(mirrorDir(wsRoot), "templates", "old.md")), "stale mirror file removed on re-import");
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "SKILL.md")), "current bundle still installed (source)");
    assert.ok(existsSync(path.join(mirrorDir(wsRoot), "SKILL.md")), "current bundle still installed (mirror)");
  });

  it("gives two same-named collections imported together a place each", async () => {
    const importFrom = (registry: string) =>
      writeImportedCollection({ registry, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "2026-06-27T00:00:00Z" });
    const results = await Promise.all([importFrom("first"), importFrom("second")]);
    const registryAt = (slug: string): unknown => JSON.parse(readFileSync(path.join(sourceDir(wsRoot, slug), ".origin.json"), "utf-8")).registry;
    assert.deepEqual(
      results.map((result) => result.ok && [result.localSlug, result.seedWritten, registryAt(result.localSlug)]),
      [
        ["movies", 1, "first"],
        ["movies-2", 1, "second"],
      ],
    );
  });

  /** A bundle that runs `act` when its files are first read for writing, after the slug was picked. */
  function bundleActing(act: () => void): Map<string, string> {
    const pending = [act];
    return new (class extends Map<string, string> {
      override [Symbol.iterator](): MapIterator<[string, string]> {
        pending.splice(0).forEach((run) => run());
        return super[Symbol.iterator]();
      }
    })(makeBundle());
  }
  const importBundle = (bundle: Map<string, string>) =>
    writeImportedCollection({ registry: REGISTRY, entry, bundle, workspaceRoot: wsRoot, nowIso: "2026-06-27T00:00:00Z" });

  [sourceDir, mirrorDir].forEach((dirOf) => {
    it(`keeps a collection written at ${dirOf.name} while the import runs`, async () => {
      const author = () => {
        mkdirSync(dirOf(wsRoot), { recursive: true });
        writeFileSync(path.join(dirOf(wsRoot), "SKILL.md"), "mine");
      };
      const result = await importBundle(bundleActing(author));
      assert.equal(result.ok ? 0 : result.status, 409);
      assert.equal(readFileSync(path.join(dirOf(wsRoot), "SKILL.md"), "utf-8"), "mine");
      const retried = await importBundle(makeBundle());
      assert.equal(retried.ok && retried.localSlug, "movies-2");
    });
  });

  it("holds the active folder from the start, so that a skill created under that name is refused there", async () => {
    const refused: unknown[] = [];
    const author = () => {
      mkdirSync(path.dirname(mirrorDir(wsRoot)), { recursive: true });
      try {
        mkdirSync(mirrorDir(wsRoot));
      } catch (err) {
        refused.push(isErrorWithCode(err) && err.code);
      }
    };
    const result = await importBundle(bundleActing(author));
    assert.equal(result.ok && result.localSlug, "movies");
    assert.deepEqual(refused, ["EEXIST"]);
  });

  it("imports when the active skills folder is the staging one under another name", async () => {
    mkdirSync(path.join(wsRoot, "data", "skills"), { recursive: true });
    mkdirSync(path.join(wsRoot, ".claude"), { recursive: true });
    symlinkSync(path.join(wsRoot, "data", "skills"), path.join(wsRoot, ".claude", "skills"), "junction");
    const fresh = await importBundle(makeBundle());
    assert.equal(fresh.ok && fresh.localSlug, "movies");
    const again = await importBundle(makeBundle());
    assert.equal(again.ok && again.updated, true);
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "SKILL.md")));
  });

  it("imports for the first time when the active skills folder will be the staging one under another name", async () => {
    mkdirSync(path.join(wsRoot, "data"), { recursive: true });
    symlinkSync(path.join(wsRoot, "data"), path.join(wsRoot, ".claude"), "junction");
    const fresh = await importBundle(makeBundle());
    assert.equal(fresh.ok && fresh.localSlug, "movies");
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "SKILL.md")));
  });

  // Windows resolves a relative link reached through a junction against the junction's own path, so there it leads nowhere.
  it(
    "imports and updates when the active skills folder is a relative link, under a linked folder, to the staging one before it exists",
    { skip: IS_WINDOWS },
    async () => {
      mkdirSync(path.join(wsRoot, "data"), { recursive: true });
      mkdirSync(path.join(wsRoot, "cfg", "active"), { recursive: true });
      symlinkSync(path.join(wsRoot, "cfg", "active"), path.join(wsRoot, ".claude"), "junction");
      symlinkSync(["..", "..", "data", "skills"].join(path.sep), path.join(wsRoot, "cfg", "active", "skills"), "dir");
      const fresh = await importBundle(makeBundle());
      assert.equal(fresh.ok && fresh.localSlug, "movies");
      const again = await importBundle(makeBundle());
      assert.equal(again.ok && again.updated, true);
      assert.ok(existsSync(path.join(sourceDir(wsRoot), "SKILL.md")));
    },
  );

  (
    [
      ["the staging skills folder", ["data", "skills"]],
      ["the data folder", ["data"]],
    ] as const
  ).forEach(([what, block]) => {
    // A junction cannot lead to a file, so on Windows the layout with data a file does not exist.
    it(`refuses (409) an import when .claude leads to data and a file stands where ${what} would be`, { skip: IS_WINDOWS && block.length === 1 }, async () => {
      const blocked = path.join(wsRoot, ...block);
      mkdirSync(path.dirname(blocked), { recursive: true });
      writeFileSync(blocked, "not a folder");
      symlinkSync(path.join(wsRoot, "data"), path.join(wsRoot, ".claude"), "junction");
      const result = await importBundle(makeBundle());
      assert.equal(result.ok ? 0 : result.status, 409);
    });
  });

  it("leaves the folders an earlier version's import set aside, which may hold the only copy or another collection's records", async () => {
    const leftover = (prefix: string): string => path.join(path.dirname(sourceDir(wsRoot)), `${prefix}movies`);
    [".importing-", ".backup-"].forEach((prefix) => {
      mkdirSync(leftover(prefix), { recursive: true });
      writeFileSync(path.join(leftover(prefix), "SKILL.md"), "left by an earlier version");
    });
    assert.ok((await importBundle(makeBundle())).ok);
    assert.ok((await importBundle(makeBundle())).ok);
    assert.deepEqual([existsSync(leftover(".importing-")), existsSync(leftover(".backup-"))], [true, true]);
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "SKILL.md")));
  });

  it("imports and updates when the active skills folder is a link to the staging one before it exists", async () => {
    mkdirSync(path.join(wsRoot, "data"), { recursive: true });
    mkdirSync(path.join(wsRoot, ".claude"), { recursive: true });
    symlinkSync(path.join(wsRoot, "data", "skills"), path.join(wsRoot, ".claude", "skills"), "junction");
    const fresh = await importBundle(makeBundle());
    assert.equal(fresh.ok && fresh.localSlug, "movies");
    const again = await importBundle(makeBundle());
    assert.equal(again.ok && again.updated, true);
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "SKILL.md")));
  });

  [
    ["staging", sourceDir],
    ["active", mirrorDir],
  ].forEach(([where, dirOf]) => {
    it(`takes another name when a link that leads nowhere holds the ${where} one`, async () => {
      const held = typeof dirOf === "function" ? dirOf(wsRoot) : "";
      mkdirSync(path.dirname(held), { recursive: true });
      symlinkSync(path.join(wsRoot, "nowhere"), held, "junction");
      const result = await importBundle(makeBundle());
      assert.equal(result.ok && result.localSlug, "movies-2");
    });
  });

  it("counts an import as a change, so a delete of what was loaded before it refuses", async () => {
    const before = collectionChangeCount(wsRoot);
    await importBundle(makeBundle());
    assert.equal(collectionChangeCount(wsRoot) - before, 2);
  });

  it("keeps what only the installation holds when the active folder is that installation under another name", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    rmSync(mirrorDir(wsRoot), { recursive: true, force: true });
    symlinkSync(sourceDir(wsRoot), mirrorDir(wsRoot), "junction");
    const again = await importBundle(makeBundle());
    assert.equal(again.ok && again.updated, true);
    assert.ok(existsSync(path.join(sourceDir(wsRoot), ".origin.json")));
    const third = await importBundle(makeBundle());
    assert.equal(third.ok && third.localSlug, "movies");
  });

  it("refuses an update whose active folder leads to another installation, and changes nothing", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    const other = await writeImportedCollection({
      registry: "another-registry",
      entry,
      bundle: makeBundle({ "SKILL.md": "---\nname: movies\ndescription: second\n---\n# Second" }),
      workspaceRoot: wsRoot,
      nowIso: "2026-06-27T00:00:00Z",
    });
    if (!other.ok) assert.fail(other.error);
    const otherInstall = sourceDir(wsRoot, other.localSlug);
    const before = readdirSync(otherInstall).sort();
    rmSync(mirrorDir(wsRoot), { recursive: true, force: true });
    symlinkSync(otherInstall, mirrorDir(wsRoot), "junction");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.deepEqual(readdirSync(otherInstall).sort(), before);
    assert.match(readFileSync(path.join(otherInstall, "SKILL.md"), "utf-8"), /Second/);
  });

  it("refuses an update when a folder inside the active copy is a link, and changes nothing it leads to", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    mkdirSync(path.join(wsRoot, "shared-views"));
    writeFileSync(path.join(wsRoot, "shared-views", "cinema.html"), "theirs");
    rmSync(path.join(mirrorDir(wsRoot), "views"), { recursive: true, force: true });
    symlinkSync(path.join(wsRoot, "shared-views"), path.join(mirrorDir(wsRoot), "views"), "junction");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.equal(readFileSync(path.join(wsRoot, "shared-views", "cinema.html"), "utf-8"), "theirs");
  });

  it("activates a skill whose active skills folder is kept inside the installations folder", async () => {
    mkdirSync(path.join(sourceDir(wsRoot, "active")), { recursive: true });
    rmSync(path.dirname(mirrorDir(wsRoot)), { recursive: true, force: true });
    mkdirSync(path.dirname(path.dirname(mirrorDir(wsRoot))), { recursive: true });
    symlinkSync(sourceDir(wsRoot, "active"), path.dirname(mirrorDir(wsRoot)), "junction");
    assert.equal((await importBundle(makeBundle())).ok, true);
    assert.ok(existsSync(path.join(sourceDir(wsRoot, "active"), "movies", "schema.json")));
  });

  it("reports a fresh install whose active copy could not be written until it can be, then activates it", { skip: CANNOT_LOCK_FOLDERS }, async () => {
    const lockActiveOnceInstalled = (): Map<string, string> =>
      new (class extends Map<string, string> {
        // The active copy is written from the bundle's names, read once the installation is in place.
        override keys(): MapIterator<string> {
          if (existsSync(path.join(sourceDir(wsRoot), ".origin.json")) && existsSync(mirrorDir(wsRoot))) chmodSync(mirrorDir(wsRoot), READ_ONLY_DIR);
          return super.keys();
        }
      })(makeBundle());
    const result = await importBundle(lockActiveOnceInstalled());
    assert.equal(result.ok ? 0 : result.status, 500);
    const stillLocked = await importBundle(lockActiveOnceInstalled());
    chmodSync(mirrorDir(wsRoot), WRITABLE_DIR);
    assert.equal(stillLocked.ok ? 0 : stillLocked.status, 500);
    const again = await importBundle(makeBundle());
    assert.equal(again.ok && again.localSlug, "movies");
    assert.ok(existsSync(path.join(mirrorDir(wsRoot), "SKILL.md")));
  });

  it("reports an update whose active copy could not be written and is left unreadable", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    writeFileSync(path.join(mirrorDir(wsRoot), "schema.json"), "{ not json");
    rmSync(path.join(mirrorDir(wsRoot), "SKILL.md"));
    mkdirSync(path.join(mirrorDir(wsRoot), "SKILL.md"));
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 500);
  });

  it("refuses an update whose installation holds the active skills folder, and changes nothing", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    const activeInside = path.join(sourceDir(wsRoot), "active");
    renameSync(path.dirname(mirrorDir(wsRoot)), activeInside);
    writeFileSync(path.join(activeInside, "movies", "other.txt"), "kept");
    symlinkSync(activeInside, path.dirname(mirrorDir(wsRoot)), "junction");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.equal(readFileSync(path.join(activeInside, "movies", "other.txt"), "utf-8"), "kept");
  });

  it("refuses an update whose installation holds the records, and keeps them", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    const records = path.dirname(seedFile(wsRoot));
    const inside = path.join(sourceDir(wsRoot), "records");
    mkdirSync(path.dirname(records), { recursive: true });
    mkdirSync(inside);
    writeFileSync(path.join(inside, "edited.json"), "{}");
    rmSync(records, { recursive: true, force: true });
    symlinkSync(inside, records, "junction");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(inside, "edited.json")));
  });

  it("keeps records that lead into the name an earlier version filled", async () => {
    const records = path.dirname(seedFile(wsRoot));
    const filling = path.join(path.dirname(sourceDir(wsRoot)), ".mulmoclaude-replacing-movies");
    mkdirSync(filling, { recursive: true });
    writeFileSync(path.join(filling, "edited.json"), "{}");
    mkdirSync(path.dirname(records), { recursive: true });
    symlinkSync(filling, records, "junction");
    const imported = await importBundle(makeBundle());
    assert.equal(imported.ok, true, JSON.stringify(imported));
    assert.ok(existsSync(path.join(filling, "edited.json")));
  });

  it("refuses an update whose collection now keeps its records inside the installation", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    const schemaPath = path.join(sourceDir(wsRoot), "schema.json");
    const schema = JSON.parse(readFileSync(schemaPath, "utf-8"));
    writeFileSync(schemaPath, JSON.stringify({ ...schema, dataPath: "data/skills/movies/items" }));
    writeFileSync(path.join(mirrorDir(wsRoot), "schema.json"), JSON.stringify({ ...schema, dataPath: "data/skills/movies/items" }));
    mkdirSync(path.join(sourceDir(wsRoot), "items"));
    writeFileSync(path.join(sourceDir(wsRoot), "items", "edited.json"), "{}");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "items", "edited.json")));
  });

  /** Rewrites the schema of `movies` in the given copies with `change`. */
  const editSchema = (dirs: string[], change: (schema: Record<string, unknown>) => Record<string, unknown>): void => {
    for (const dir of dirs) {
      const schemaPath = path.join(dir, "schema.json");
      writeFileSync(schemaPath, JSON.stringify(change(JSON.parse(readFileSync(schemaPath, "utf-8")))));
    }
  };

  it("refuses to put back an interrupted install that holds a collection's records", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    const aside = path.join(path.dirname(sourceDir(wsRoot)), ".mulmoclaude-previous-movies.0e0e0e0e-0000-4000-8000-000000000000");
    renameSync(sourceDir(wsRoot), aside);
    editSchema([mirrorDir(wsRoot)], (schema) => ({
      ...schema,
      dataPath: "data/skills/.mulmoclaude-previous-movies.0e0e0e0e-0000-4000-8000-000000000000/items",
    }));
    mkdirSync(path.join(aside, "items"));
    writeFileSync(path.join(aside, "items", "a.json"), "{}");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(aside, "items", "a.json")));
  });

  it("refuses an update whose installed schema alone keeps its records inside the installation", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    editSchema([sourceDir(wsRoot)], (schema) => ({ ...schema, dataPath: "data/skills/movies/items" }));
    mkdirSync(path.join(sourceDir(wsRoot), "items"));
    writeFileSync(path.join(sourceDir(wsRoot), "items", "a.json"), "{}");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "items", "a.json")));
  });

  it("refuses an update of an installation with no active copy whose schema keeps records inside it", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    rmSync(mirrorDir(wsRoot), { recursive: true, force: true });
    editSchema([sourceDir(wsRoot)], (schema) => ({ ...schema, dataPath: "data/skills/movies/items" }));
    mkdirSync(path.join(sourceDir(wsRoot), "items"));
    writeFileSync(path.join(sourceDir(wsRoot), "items", "a.json"), "{}");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "items", "a.json")));
  });

  it("refuses an update whose installation, put back after an interrupted swap, keeps records inside it", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    editSchema([sourceDir(wsRoot)], (schema) => ({ ...schema, dataPath: "data/skills/movies/items" }));
    mkdirSync(path.join(sourceDir(wsRoot), "items"));
    writeFileSync(path.join(sourceDir(wsRoot), "items", "a.json"), "{}");
    const aside = path.join(path.dirname(sourceDir(wsRoot)), ".mulmoclaude-previous-movies.0e0e0e0e-0000-4000-8000-000000000000");
    renameSync(sourceDir(wsRoot), aside);
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "items", "a.json")));
  });

  it("refuses (409) an import when a file stands where the installed-skills folder would be", async () => {
    mkdirSync(path.dirname(path.dirname(sourceDir(wsRoot))), { recursive: true });
    writeFileSync(path.dirname(sourceDir(wsRoot)), "not a folder");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
  });

  it("refuses (409) an import when a file stands above the installed-skills folder", async () => {
    const above = path.dirname(path.dirname(sourceDir(wsRoot)));
    mkdirSync(path.dirname(above), { recursive: true });
    writeFileSync(above, "not a folder");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
  });

  it("refuses an update whose data-source file sits inside the installation", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    editSchema([sourceDir(wsRoot), mirrorDir(wsRoot)], ({ dataPath: __dropped, ...schema }) => ({
      ...schema,
      dataSource: { type: "csv", path: "data/skills/movies/source.csv" },
    }));
    writeFileSync(path.join(sourceDir(wsRoot), "source.csv"), "id\na\n");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(sourceDir(wsRoot), "source.csv")));
  });

  it("keeps another collection's records at the name an earlier version filled", async () => {
    const books = path.join(path.dirname(mirrorDir(wsRoot)), "books");
    mkdirSync(books, { recursive: true });
    const schema = {
      title: "Books",
      icon: "book",
      primaryKey: "id",
      dataPath: "data/skills/.mulmoclaude-replacing-movies",
      fields: { id: { type: "string", label: "Id", primary: true } },
    };
    writeFileSync(path.join(books, "schema.json"), JSON.stringify(schema));
    writeFileSync(path.join(books, "SKILL.md"), "---\nname: books\ndescription: x\n---\n# Books");
    const records = path.join(path.dirname(sourceDir(wsRoot)), ".mulmoclaude-replacing-movies");
    mkdirSync(records, { recursive: true });
    writeFileSync(path.join(records, "b.json"), "{}");
    const imported = await importBundle(makeBundle());
    assert.equal(imported.ok, true, JSON.stringify(imported));
    assert.ok(existsSync(path.join(records, "b.json")));
  });

  const writeBooks = (skillDir: string, dataPath: string): void => {
    mkdirSync(skillDir, { recursive: true });
    writeFileSync(path.join(skillDir, "schema.json"), JSON.stringify({ ...validSchema(), title: "Books", dataPath }));
    writeFileSync(path.join(skillDir, "SKILL.md"), "---\nname: books\ndescription: x\n---\n# Books");
  };

  it("refuses, moving nothing, when putting back an interrupted install would move another collection's active skill", async () => {
    const skills = path.dirname(sourceDir(wsRoot));
    const aside = path.join(skills, ".mulmoclaude-previous-books.0e0e0e0e-0000-4000-8000-000000000000", "active", "books");
    writeBooks(aside, "data/books/items");
    const active = path.join(wsRoot, ".claude", "skills", "books");
    mkdirSync(path.dirname(active), { recursive: true });
    symlinkSync(aside, active, "junction");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(active, "SKILL.md")));
  });

  const writeNotes = (dir: string): void => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "SKILL.md"), "---\nname: notes\ndescription: x\n---\n# Notes");
  };
  const linkActive = (target: string, name: string): string => {
    const active = path.join(wsRoot, ".claude", "skills", name);
    mkdirSync(path.dirname(active), { recursive: true });
    symlinkSync(target, active, "junction");
    return active;
  };

  it("refuses, moving nothing, when putting back an interrupted install would move a skill that is not a collection", async () => {
    const aside = path.join(path.dirname(sourceDir(wsRoot)), ".mulmoclaude-previous-books.0e0e0e0e-0000-4000-8000-000000000000", "notes");
    writeNotes(aside);
    const active = linkActive(aside, "notes");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(active, "SKILL.md")));
  });

  it("keeps a skill that is not a collection at the name an earlier version filled", async () => {
    const leftover = path.join(path.dirname(sourceDir(wsRoot)), ".mulmoclaude-replacing-movies", "notes");
    writeNotes(leftover);
    linkActive(leftover, "notes");
    const imported = await importBundle(makeBundle());
    assert.equal(imported.ok, true, JSON.stringify(imported));
    assert.ok(existsSync(path.join(leftover, "SKILL.md")));
  });

  it("refuses, moving nothing, when putting back an interrupted install would move a link to another collection's records", async () => {
    const skills = path.dirname(sourceDir(wsRoot));
    writeBooks(path.join(wsRoot, ".claude", "skills", "books"), "data/skills/.mulmoclaude-previous-old.0e0e0e0e-0000-4000-8000-000000000000/items");
    const records = path.join(wsRoot, "data", "books", "items");
    mkdirSync(records, { recursive: true });
    writeFileSync(path.join(records, "a.json"), "{}");
    const aside = path.join(skills, ".mulmoclaude-previous-old.0e0e0e0e-0000-4000-8000-000000000000");
    mkdirSync(aside, { recursive: true });
    symlinkSync(records, path.join(aside, "items"), "junction");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(aside, "items", "a.json")));
  });

  it("refuses, changing nothing, an update whose installation is a link into the copy an earlier swap set aside", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    const aside = path.join(path.dirname(sourceDir(wsRoot)), ".mulmoclaude-previous-movies.0e0e0e0e-0000-4000-8000-000000000000");
    renameSync(sourceDir(wsRoot), aside);
    symlinkSync(aside, sourceDir(wsRoot), "junction");
    const result = await importBundle(makeBundle({ "SKILL.md": "newer" }));
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.notEqual(readFileSync(path.join(sourceDir(wsRoot), "SKILL.md"), "utf-8"), "newer");
  });

  it("refuses, keeping it, an update that would clear a set-aside copy holding another skill whose installation is a link to this one", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    const notes = path.join(path.dirname(sourceDir(wsRoot)), ".mulmoclaude-replacing-movies", "notes");
    mkdirSync(notes, { recursive: true });
    writeFileSync(path.join(notes, "SKILL.md"), "# notes");
    symlinkSync(sourceDir(wsRoot), sourceDir(wsRoot, "books"), "junction");
    symlinkSync(notes, path.join(wsRoot, ".claude", "skills", "books"), "junction");
    const result = await importBundle(makeBundle({ "SKILL.md": "newer" }));
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.equal(readFileSync(path.join(notes, "SKILL.md"), "utf-8"), "# notes");
  });

  it("updates a collection whose active folder is spelled in another case, on a volume that ignores case", async (ctx) => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    if (!existsSync(path.join(path.dirname(mirrorDir(wsRoot)), "MOVIES"))) {
      ctx.skip("this volume tells case apart");
      return;
    }
    const spelled = path.join(path.dirname(mirrorDir(wsRoot)), "Movies");
    renameSync(mirrorDir(wsRoot), `${spelled}-moving`);
    renameSync(`${spelled}-moving`, spelled);
    const result = await importBundle(makeBundle({ "SKILL.md": "---\nname: movies\ndescription: x\n---\n# Newer" }));
    assert.equal(result.ok && result.updated, true);
  });

  it("refuses, moving nothing, when putting back an interrupted install would move the active skills folder", async () => {
    const skills = path.dirname(sourceDir(wsRoot));
    const aside = path.join(skills, ".mulmoclaude-previous-books.0e0e0e0e-0000-4000-8000-000000000000", "active");
    mkdirSync(aside, { recursive: true });
    const active = path.join(wsRoot, ".claude", "skills");
    mkdirSync(path.dirname(active), { recursive: true });
    symlinkSync(aside, active, "junction");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(active));
  });

  it("imports when a set-aside copy holding records has its installation in place, so nothing puts it back", async () => {
    const skills = path.dirname(sourceDir(wsRoot));
    writeBooks(path.join(wsRoot, ".claude", "skills", "books"), "data/skills/.mulmoclaude-previous-books.0e0e0e0e-0000-4000-8000-000000000000/items");
    mkdirSync(path.join(skills, "books"), { recursive: true });
    const records = path.join(skills, ".mulmoclaude-previous-books.0e0e0e0e-0000-4000-8000-000000000000", "items");
    mkdirSync(records, { recursive: true });
    writeFileSync(path.join(records, "b.json"), "{}");
    assert.equal((await importBundle(makeBundle())).ok, true);
    assert.ok(existsSync(path.join(records, "b.json")));
  });

  it("imports when another collection's records sit beside the active copy, which is not swapped", async () => {
    writeBooks(path.join(wsRoot, ".claude", "skills", "books"), ".claude/skills/.mulmoclaude-replacing-movies/items");
    const records = path.join(path.dirname(mirrorDir(wsRoot)), ".mulmoclaude-replacing-movies", "items");
    mkdirSync(records, { recursive: true });
    writeFileSync(path.join(records, "b.json"), "{}");
    assert.equal((await importBundle(makeBundle())).ok, true);
    assert.ok(existsSync(path.join(records, "b.json")));
  });

  it("imports when another collection's records sit in a copy another slug's import is filling", async () => {
    const books = path.join(wsRoot, ".claude", "skills", "books");
    mkdirSync(books, { recursive: true });
    const schema = { ...validSchema(), title: "Books", dataPath: "data/skills/.mulmoclaude-replacing-books/items" };
    writeFileSync(path.join(books, "schema.json"), JSON.stringify(schema));
    writeFileSync(path.join(books, "SKILL.md"), "---\nname: books\ndescription: x\n---\n# Books");
    const records = path.join(path.dirname(sourceDir(wsRoot)), ".mulmoclaude-replacing-books", "items");
    mkdirSync(records, { recursive: true });
    writeFileSync(path.join(records, "b.json"), "{}");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok, true);
    assert.ok(existsSync(path.join(records, "b.json")));
  });

  it("reports a bundle that cannot be written with its own error, not as a slug taken meanwhile", async () => {
    const bundle = new Map(
      [...makeBundle()]
        .filter(([rel]) => !rel.startsWith("views/"))
        .concat([
          ["views", "a file"],
          ["views/a.html", "<html></html>"],
        ]),
    );
    const outcome = await importBundle(bundle).then(
      (result) => (result.ok ? "ok" : result.error),
      () => "threw",
    );
    assert.equal(outcome, "threw");
  });

  it("refuses an update whose active folder holds the installed skills folder", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    const skillsDir = path.dirname(sourceDir(wsRoot));
    const moved = path.join(mirrorDir(wsRoot), "installed");
    renameSync(skillsDir, moved);
    symlinkSync(moved, skillsDir, "junction");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
    assert.ok(existsSync(path.join(moved, "movies", ".origin.json")));
  });

  it("refuses an update whose installation and active folder are links to one folder", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    const shared = path.join(wsRoot, "shared-movies");
    renameSync(sourceDir(wsRoot), shared);
    symlinkSync(shared, sourceDir(wsRoot), "junction");
    rmSync(mirrorDir(wsRoot), { recursive: true, force: true });
    symlinkSync(shared, mirrorDir(wsRoot), "junction");
    const result = await importBundle(makeBundle());
    assert.equal(result.ok ? 0 : result.status, 409);
  });

  it("refuses, as a conflict, an update whose active folder is a link to nothing", async () => {
    assert.equal((await importBundle(makeBundle())).ok, true);
    rmSync(mirrorDir(wsRoot), { recursive: true, force: true });
    symlinkSync(path.join(tmpdir(), `nowhere-${process.pid}`), mirrorDir(wsRoot), "junction");
    configureWorkspaceBoundary({ root: wsRoot, enforced: () => true });
    try {
      const result = await importBundle(makeBundle());
      assert.equal(result.ok ? 0 : result.status, 409);
    } finally {
      configureWorkspaceBoundary(null);
    }
  });

  it("gives the active folder back when the install fails", async () => {
    const fail = () => {
      throw new Error("no room");
    };
    await assert.rejects(importBundle(bundleActing(fail)));
    assert.equal(existsSync(mirrorDir(wsRoot)), false);
  });

  it("keeps a record that appears while the import runs", async () => {
    const author = () => {
      mkdirSync(path.dirname(seedFile(wsRoot)), { recursive: true });
      writeFileSync(seedFile(wsRoot), "mine");
    };
    const result = await importBundle(bundleActing(author));
    assert.equal(result.ok && result.seedWritten, 0);
    assert.equal(readFileSync(seedFile(wsRoot), "utf-8"), "mine");
  });

  it("adds no sample records when another record appears while the import runs", async () => {
    const other = path.join(path.dirname(seedFile(wsRoot)), "mine.json");
    const author = () => {
      mkdirSync(path.dirname(other), { recursive: true });
      writeFileSync(other, "{}");
    };
    const result = await importBundle(bundleActing(author));
    assert.equal(result.ok && result.seedSkipped, true);
    assert.equal(existsSync(seedFile(wsRoot)), false);
  });

  it("changes nothing when the records folder cannot be listed", { skip: process.platform === "win32" || process.getuid?.() === 0 }, async () => {
    await importBundle(makeBundle());
    writeFileSync(seedFile(wsRoot), "edited");
    chmodSync(path.dirname(seedFile(wsRoot)), 0o300);
    const newer = makeBundle({ "SKILL.md": "newer" });
    await assert.rejects(importBundle(newer), { code: "EACCES" });
    chmodSync(path.dirname(seedFile(wsRoot)), 0o755);
    assert.equal(readFileSync(seedFile(wsRoot), "utf-8"), "edited");
    assert.notEqual(readFileSync(path.join(sourceDir(wsRoot), "SKILL.md"), "utf-8"), "newer");
  });

  it("renames past a slug path that exists as a non-directory file", async () => {
    mkdirSync(path.dirname(sourceDir(wsRoot)), { recursive: true });
    writeFileSync(sourceDir(wsRoot), "i am a file, not a directory");
    const result = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t" });
    assert.ok(result.ok);
    if (result.ok) assert.equal(result.localSlug, "movies-2");
  });

  it("returns 409 when the data path exists as a non-directory file", async () => {
    mkdirSync(path.join(wsRoot, "data", "collections", "movies"), { recursive: true });
    writeFileSync(path.join(wsRoot, "data", "collections", "movies", "items"), "i am a file, not a directory");
    const result = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t" });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 409);
  });

  it("returns 409 when an ancestor of the data path is a non-directory file", async () => {
    mkdirSync(path.join(wsRoot, "data", "collections"), { recursive: true });
    writeFileSync(path.join(wsRoot, "data", "collections", "movies"), "ancestor is a file, not a dir");
    const result = await writeImportedCollection({ registry: REGISTRY, entry, bundle: makeBundle(), workspaceRoot: wsRoot, nowIso: "t" });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 409);
  });

  const besideMovies = (prefix: string): string =>
    path.join(path.dirname(sourceDir(wsRoot)), `.mulmoclaude-${prefix}-movies${prefix === "previous" ? ".0e0e0e0e-0000-4000-8000-000000000000" : ""}`);

  it("puts back an install that an interrupted import left aside, updates it, and leaves what an earlier version filled", async () => {
    await importBundle(makeBundle());
    renameSync(sourceDir(wsRoot), besideMovies("previous"));
    mkdirSync(besideMovies("replacing"));
    writeFileSync(path.join(besideMovies("replacing"), "junk.txt"), "half");
    const result = await importBundle(makeBundle({ "SKILL.md": "newer" }));
    assert.deepEqual(result.ok && [result.localSlug, result.updated], ["movies", true]);
    assert.equal(readFileSync(path.join(sourceDir(wsRoot), "SKILL.md"), "utf-8"), "newer");
    assert.ok(!existsSync(path.join(sourceDir(wsRoot), "junk.txt")));
    assert.deepEqual(readdirSync(path.dirname(sourceDir(wsRoot))).sort(), [".mulmoclaude-replacing-movies", "movies"]);
    assert.equal(readFileSync(path.join(besideMovies("replacing"), "junk.txt"), "utf-8"), "half");
  });
});

// The ENOENT branch of `statType` is invisible to the integration tests on
// POSIX (there a file ancestor yields ENOTDIR, not ENOENT) — but it IS the path
// Windows takes for the same layout. Test `hasNonDirAncestor` directly so every
// runner covers the logic that turns a file-ancestor conflict into a 409.
describe("livePlaces", () => {
  it("still fails on a skills folder that is a real folder it cannot list", { skip: CANNOT_LOCK_FOLDERS }, async () => {
    const root = mkdtempSync(path.join(tmpdir(), "mc-places-"));
    const staging = path.join(root, "data", "skills");
    try {
      mkdirSync(staging, { recursive: true });
      chmodSync(staging, 0);
      await assert.rejects(livePlaces(root), { code: "EACCES" });
    } finally {
      chmodSync(staging, WRITABLE_DIR);
      rmSync(root, { recursive: true, force: true });
    }
  });

  // Windows does not make a link that leads to itself.
  [
    { how: "leading nowhere", leadsTo: (link: string) => path.join(path.dirname(link), "gone"), skip: false },
    { how: "round in a loop", leadsTo: (link: string) => link, skip: IS_WINDOWS },
    { how: "to a name too long to exist", leadsTo: (link: string) => path.join(path.dirname(link), "x".repeat(NAME_TOO_LONG)), skip: IS_WINDOWS },
  ].forEach(({ how, leadsTo, skip }) => {
    it(`reads a staging folder that is a link ${how} as holding no skill`, { skip }, async () => {
      const root = mkdtempSync(path.join(tmpdir(), "mc-places-"));
      try {
        mkdirSync(path.join(root, ".claude", "skills", "movies"), { recursive: true });
        mkdirSync(path.join(root, "data"));
        const link = path.join(root, "data", "skills");
        symlinkSync(leadsTo(link), link, "junction");
        const places = await livePlaces(root);
        assert.deepEqual(
          places.map((place) => place.slug),
          ["movies"],
        );
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });
  });
});

describe("hasNonDirAncestor", () => {
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "mc-ancestor-"));
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("true when an ancestor of the target is a non-directory file", async () => {
    writeFileSync(path.join(root, "a"), "i am a file");
    assert.equal(await hasNonDirAncestor(path.join(root, "a", "b", "c")), true);
  });

  it("false when the whole existing ancestor chain is directories", async () => {
    mkdirSync(path.join(root, "a", "b"), { recursive: true });
    assert.equal(await hasNonDirAncestor(path.join(root, "a", "b", "c")), false);
  });

  it("false when the target is genuinely absent under an existing directory", async () => {
    assert.equal(await hasNonDirAncestor(path.join(root, "missing", "deep", "leaf")), false);
  });
});

describe("createSeedRecord", () => {
  it("keeps a record of the same name that is already there", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "seed-record-"));
    try {
      const filePath = path.join(dir, "a.json");
      writeFileSync(filePath, "mine");
      assert.equal(await createSeedRecord(filePath, "seed"), false);
      assert.equal(readFileSync(filePath, "utf-8"), "mine");
      assert.equal(await createSeedRecord(path.join(dir, "b.json"), "seed"), true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
