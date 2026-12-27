// PATCH on the item route, over HTTP and against real files: what the request
// does not name stays as stored, and each refusal has its own status.

import { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";

const NOTES = {
  title: "Notes",
  icon: "note",
  dataPath: "data/notes/items",
  primaryKey: "id",
  fields: {
    id: { type: "string", label: "ID", primary: true, required: true },
    title: { type: "string", label: "Title" },
    memo: { type: "string", label: "Memo" },
  },
};
const { dataPath: __notesPath, ...UNSTORED } = NOTES;
const STORED = { id: "first", title: "Milk", memo: "old", source: "imported" };

const workspace = mkdtempSync(path.join(tmpdir(), "collections-item-patch-"));
const recordFile = path.join(workspace, "data/notes/items/first.json");
const original = { home: process.env.HOME, workspace: process.env.MULMOCLAUDE_WORKSPACE_PATH };
let server: Server;
let base: string;

function writeSkill(slug: string, schema: object): void {
  const dir = path.join(workspace, ".claude/skills", slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${slug}\ndescription: test fixture\n---\nbody\n`);
  writeFileSync(path.join(dir, "schema.json"), JSON.stringify(schema));
}

function restoreEnv(name: string, value: string | undefined): void {
  if (value === undefined) Reflect.deleteProperty(process.env, name);
  else process.env[name] = value;
}

async function patch(body: unknown, target = "notes/items/first"): Promise<{ status: number; body: unknown }> {
  const response = await fetch(`${base}/api/collections/${target}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

before(async () => {
  process.env.HOME = workspace;
  process.env.MULMOCLAUDE_WORKSPACE_PATH = workspace;
  await import("../../../server/workspace/collections/configure.js");
  const { default: router } = await import("../../../server/api/routes/collections.js");
  writeSkill("notes", NOTES);
  writeSkill("rows", { ...UNSTORED, dataSource: { type: "csv", path: "data/rows.csv" } });
  mkdirSync(path.dirname(recordFile), { recursive: true });
  writeFileSync(path.join(workspace, "data/rows.csv"), "id,title,memo\nfirst,Milk,old\n");
  const app = express().use(express.json()).use(router);
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  restoreEnv("HOME", original.home);
  restoreEnv("MULMOCLAUDE_WORKSPACE_PATH", original.workspace);
  rmSync(workspace, { recursive: true, force: true });
});

beforeEach(() => writeFileSync(recordFile, JSON.stringify(STORED)));

describe("PATCH /api/collections/:slug/items/:itemId", () => {
  it("sets, removes and fills the named fields and keeps the rest", async () => {
    const result = await patch({ set: { title: "Oat milk" }, unset: ["memo"], fill: { title: "x", agreed: false } });
    const item = { id: "first", title: "Oat milk", agreed: false, source: "imported" };
    assert.deepEqual(result, { status: 200, body: { itemId: "first", item } });
    assert.deepEqual(JSON.parse(readFileSync(recordFile, "utf8")), item);
  });

  it("answers 410 for a record that is gone, and 404 for a collection that is not there", async () => {
    rmSync(recordFile);
    assert.equal((await patch({ set: { title: "x" } })).status, 410);
    assert.equal(existsSync(recordFile), false);
    assert.equal((await patch({ set: { title: "x" } }, "nothing/items/first")).status, 404);
  });

  it("does not call a record gone when it is there and cannot be read", async () => {
    for (const broken of ["[]", "{ half"]) {
      writeFileSync(recordFile, broken);
      assert.equal((await patch({ set: { title: "x" } })).status, 500);
      assert.equal(readFileSync(recordFile, "utf8"), broken);
    }
  });

  it("does not call it gone under another case either, where the disk ignores case", async (context) => {
    writeFileSync(recordFile, "[]");
    const isCaseIgnored = existsSync(recordFile.replace("first.json", "FIRST.json"));
    if (isCaseIgnored) assert.equal((await patch({ set: { title: "x" } }, "notes/items/FIRST")).status, 500);
    else context.skip("this disk tells the names apart");
  });

  it("refuses a body that is not a patch, a bad id and a read-only collection", async () => {
    assert.equal((await patch({ set: [] })).status, 400);
    assert.equal((await patch({ set: { title: "x" } }, "notes/items/..%2Ffirst")).status, 400);
    assert.equal((await patch({ set: { title: "x" } }, "rows/items/first")).status, 405);
    assert.deepEqual(JSON.parse(readFileSync(recordFile, "utf8")), STORED);
  });
});
