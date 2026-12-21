// An import writes the active copy and its seed records last. Where they may not go must be known before the collection is installed,
// or the import reports a failure over a collection it already replaced.
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { writeImportedCollection, dataSkillDir } from "../../src/collection/registry/server/importWriter.ts";
import { configureCollectionHost } from "../../src/collection/server/index.ts";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import type { RegistryEntry } from "../../src/collection/registry/registryIndex.ts";
import { makeTempDir } from "../helpers/tempDir.js";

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

const entry = (version: string): RegistryEntry => ({
  id: "isamu/movies",
  author: "isamu",
  slug: "movies",
  title: "Movies",
  icon: "movie",
  description: "d",
  version,
  tags: [],
  license: "MIT",
  fieldCount: 1,
  views: [],
  hasSeed: true,
  seedCount: 1,
  path: "collections/isamu/movies",
  contentSha: version,
  registryName: "official",
});

const SCHEMA = {
  title: "Movies",
  icon: "movie",
  dataPath: "data/movies/items",
  primaryKey: "id",
  fields: { id: { type: "string", label: "ID", primary: true } },
};

const bundle = (version: string): Map<string, string> =>
  new Map([
    ["SKILL.md", `---\nname: movies\ndescription: ${version}\n---\n`],
    ["schema.json", JSON.stringify(SCHEMA)],
    ["seed/items/a.json", JSON.stringify({ id: "a" })],
  ]);

const install = (workspaceRoot: string, version: string) =>
  writeImportedCollection({ registry: "official", entry: entry(version), bundle: bundle(version), workspaceRoot, nowIso: "2026-06-27T00:00:00Z" });

const itemsOf = (root: string): string => path.join(root, "data", "collections", "movies", "items");

const refusal = (attempt: ReturnType<typeof install>): Promise<string> => attempt.then((result) => (result.ok ? "installed" : result.error), String);

describe("an import whose seed may not be written", () => {
  after(() => configureWorkspaceBoundary(null));

  const PLACES: [string, () => string][] = [
    ["a link out", () => makeTempDir("import-elsewhere-")],
    ["a link to nothing", () => path.join(makeTempDir("import-elsewhere-"), "later")],
  ];
  PLACES.forEach(([name, makePlace]) => {
    it(`installs nothing over ${name}, and keeps the version already installed`, async () => {
      const root = makeTempDir("import-refused-");
      const place = makePlace();
      configureWorkspaceBoundary({ root, enforced: () => true });
      mkdirSync(path.dirname(itemsOf(root)), { recursive: true });
      symlinkSync(place, itemsOf(root), "junction");
      assert.notEqual(await refusal(install(root, "1.0.0")), "installed");
      assert.equal(existsSync(dataSkillDir(root, "movies")), false);

      rmSync(itemsOf(root), { recursive: true });
      assert.equal(await refusal(install(root, "1.0.0")), "installed");
      rmSync(itemsOf(root), { recursive: true });
      symlinkSync(place, itemsOf(root), "junction");
      assert.notEqual(await refusal(install(root, "2.0.0")), "installed");
      assert.match(readFileSync(path.join(dataSkillDir(root, "movies"), "SKILL.md"), "utf-8"), /description: 1\.0\.0/);
      assert.equal(existsSync(path.join(place, "a.json")), false);
    });
  });

  it("installs nothing when the active copy may not be written", async () => {
    const root = makeTempDir("import-refused-");
    configureWorkspaceBoundary({ root, enforced: () => true });
    mkdirSync(path.join(root, ".claude"));
    symlinkSync(makeTempDir("import-elsewhere-"), path.join(root, ".claude", "skills"), "junction");
    assert.notEqual(await refusal(install(root, "1.0.0")), "installed");
    assert.equal(existsSync(dataSkillDir(root, "movies")), false);
  });
});
