// The scaffold's devDependency ranges must match the canonical in-tree plugin,
// or every generated plugin starts on a toolchain the repo has already left.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { TEMPLATE_FILES } from "../src/template.js";

const CANONICAL_MANIFEST_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../plugins/bookmarks-plugin/package.json");

const DOCUMENTED_TOOLCHAIN = ["@vitejs/plugin-vue", "typescript", "vite", "vite-plugin-dts", "vue"];

type RangeMap = Record<string, string>;

const isRangeMap = (value: unknown): value is RangeMap =>
  typeof value === "object" && value !== null && Object.values(value).every((range) => typeof range === "string");

type DependencyField = "devDependencies" | "peerDependencies";

function rangesOf(manifestText: string, field: DependencyField, source: string): RangeMap {
  const manifest: unknown = JSON.parse(manifestText);
  const ranges = typeof manifest === "object" && manifest !== null ? Reflect.get(manifest, field) : undefined;
  assert.ok(isRangeMap(ranges), `no ${field} map in ${source}`);
  return ranges;
}

async function loadBoth(field: DependencyField = "devDependencies"): Promise<{ template: RangeMap; canonical: RangeMap }> {
  const templatePackage = TEMPLATE_FILES.find((entry) => entry.path === "package.json");
  assert.ok(templatePackage);
  const canonicalText = await readFile(CANONICAL_MANIFEST_PATH, "utf8");
  return {
    template: rangesOf(templatePackage.content, field, "template package.json"),
    canonical: rangesOf(canonicalText, field, CANONICAL_MANIFEST_PATH),
  };
}

describe("template devDependencies — synced with bookmarks-plugin", () => {
  it("bookmarks-plugin still declares every documented toolchain dep", async () => {
    const { canonical } = await loadBoth();
    const missing = DOCUMENTED_TOOLCHAIN.filter((name) => !Object.hasOwn(canonical, name));
    assert.deepEqual(missing, []);
  });

  // Template-only extras are allowed: a scaffolded plugin lives outside the
  // monorepo, so it carries the ESLint deps the in-tree plugin gets from the root.
  it("carries every bookmarks-plugin devDependency at the same range", async () => {
    const { template, canonical } = await loadBoth();
    const drifted = Object.keys(canonical)
      .filter((name) => template[name] !== canonical[name])
      .map((name) => `${name}: template ${template[name] ?? "(missing)"} vs bookmarks-plugin ${canonical[name]}`);
    assert.deepEqual(drifted, []);
  });
});

describe("template peerDependencies — synced with bookmarks-plugin", () => {
  it("declares gui-chat-protocol at the same peer range", async () => {
    const { template, canonical } = await loadBoth("peerDependencies");
    assert.ok(canonical["gui-chat-protocol"], "bookmarks-plugin has no gui-chat-protocol peer");
    assert.equal(template["gui-chat-protocol"], canonical["gui-chat-protocol"]);
  });

  it("marks the same peers optional (zod is bundled, so only its types reach consumers)", async () => {
    const templatePackage = TEMPLATE_FILES.find((entry) => entry.path === "package.json");
    assert.ok(templatePackage);
    const metaOf = (text: string): unknown => Reflect.get(JSON.parse(text), "peerDependenciesMeta");
    const canonicalMeta = metaOf(await readFile(CANONICAL_MANIFEST_PATH, "utf8"));
    assert.deepEqual(canonicalMeta, { zod: { optional: true } });
    assert.deepEqual(metaOf(templatePackage.content), canonicalMeta);
  });
});
