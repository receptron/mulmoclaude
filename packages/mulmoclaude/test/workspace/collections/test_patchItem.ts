import "../../../server/workspace/collections/configure.js"; // configure @mulmoclaude/core/collection host binding for tests
// A patch over a stored record (collection/server/patchItem.ts), against a real
// tmpdir workspace: what it does not name stays as stored, a record that is gone
// is refused, and nothing is written outside the workspace.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { loadCollection, patchItem, storeFor } from "@mulmoclaude/core/collection/server";

const SCHEMA = {
  title: "Notes",
  icon: "note",
  dataPath: "data/notes/items",
  primaryKey: "id",
  fields: {
    id: { type: "string", label: "ID", primary: true, required: true },
    title: { type: "string", label: "Title" },
    effort: { type: "number", label: "Effort" },
    doubled: { type: "derived", label: "Doubled", formula: "effort * 2" },
  },
};
const STORED = { id: "first", title: "Milk", effort: 1, doubled: 999, source: "imported" };

let workdir: string;
let emptyUserDir: string;

const recordFile = (itemId: string) => path.join(workdir, "data/notes/items", `${itemId}.json`);
const onFile = (itemId: string): unknown => JSON.parse(readFileSync(recordFile(itemId), "utf8"));

function writeSkill(slug: string, schema: object): void {
  const dir = path.join(workdir, ".claude/skills", slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${slug}\ndescription: test fixture\n---\nbody\n`);
  writeFileSync(path.join(dir, "schema.json"), JSON.stringify(schema));
}

async function patch(itemId: string, set: Record<string, unknown>, unset: string[] = [], slug = "notes") {
  const collection = await loadCollection(slug, { workspaceRoot: workdir, userSkillsDir: emptyUserDir });
  assert.ok(collection, `${slug} must load`);
  return patchItem(collection, itemId, { set, unset }, { workspaceRoot: workdir });
}

beforeEach(() => {
  workdir = mkdtempSync(path.join(tmpdir(), "collections-patch-"));
  emptyUserDir = mkdtempSync(path.join(tmpdir(), "collections-patch-user-"));
  writeSkill("notes", SCHEMA);
  mkdirSync(path.dirname(recordFile("first")), { recursive: true });
  writeFileSync(recordFile("first"), JSON.stringify(STORED));
});

afterEach(() => {
  rmSync(workdir, { recursive: true, force: true });
  rmSync(emptyUserDir, { recursive: true, force: true });
});

describe("patchItem", () => {
  it("changes and removes the named fields and keeps the others, without a stale computed one", async () => {
    const result = await patch("first", { title: "Oat milk" }, ["effort"]);
    assert.equal(result.kind, "ok");
    assert.deepEqual(onFile("first"), { id: "first", title: "Oat milk", source: "imported" });
  });

  it("refuses a record that is gone and does not bring it back", async () => {
    rmSync(recordFile("first"));
    assert.deepEqual(await patch("first", { title: "Oat milk" }), { kind: "not-found", itemId: "first" });
    assert.equal(existsSync(recordFile("first")), false);
  });

  it("keeps the record's id whatever the patch says", async () => {
    await patch("first", { id: "second" });
    await patch("first", {}, ["id"]);
    assert.deepEqual(onFile("first"), { id: "first", title: "Milk", effort: 1, source: "imported" });
    assert.equal(existsSync(recordFile("second")), false);
  });

  it("lets two patches of one record at the same time both land", async () => {
    await Promise.all([patch("first", { title: "Oat milk" }), patch("first", { effort: 5 })]);
    assert.deepEqual(onFile("first"), { id: "first", title: "Oat milk", effort: 5, source: "imported" });
  });

  it("does not write over what lands through another collection on the same folder", async () => {
    symlinkSync(path.join(workdir, "data/notes"), path.join(workdir, "data/linked"), "junction");
    writeSkill("same-notes", { ...SCHEMA, dataPath: "data/linked/items" });
    await Promise.all([patch("first", { title: "Oat milk" }), patch("first", { effort: 5 }, [], "same-notes")]);
    assert.deepEqual(onFile("first"), { id: "first", title: "Oat milk", effort: 5, source: "imported" });
    const other = await loadCollection("same-notes", { workspaceRoot: workdir, userSkillsDir: emptyUserDir });
    assert.ok(other);
    await Promise.all([patch("first", { title: "x" }), storeFor(other, { workspaceRoot: workdir }).delete?.("first")]);
    assert.equal(existsSync(recordFile("first")), false);
  });

  it("refuses any record of a singleton collection but its own", async () => {
    writeSkill("only", { ...SCHEMA, singleton: "me" });
    writeFileSync(recordFile("me"), JSON.stringify({ id: "me", title: "Mine" }));
    assert.deepEqual(await patch("first", { title: "x" }, [], "only"), { kind: "invalid-id", itemId: "first" });
    assert.deepEqual(onFile("first"), STORED);
    assert.equal((await patch("me", { title: "x" }, [], "only")).kind, "ok");
  });

  it("refuses an id that is not a file name", async () => {
    assert.deepEqual(await patch("../first", { title: "x" }), { kind: "invalid-id", itemId: "../first" });
  });

  it("refuses a read-only collection", async () => {
    mkdirSync(path.join(workdir, "data/rows"), { recursive: true });
    writeFileSync(path.join(workdir, "data/rows/rows.csv"), "id,title\nfirst,Milk\n");
    const { doubled: __computed, ...fields } = SCHEMA.fields;
    const { dataPath: __path, ...schema } = SCHEMA;
    writeSkill("rows", { ...schema, fields, dataSource: { type: "csv", path: "data/rows/rows.csv" } });
    assert.deepEqual(await patch("first", { title: "x" }, [], "rows"), { kind: "read-only" });
  });
});
