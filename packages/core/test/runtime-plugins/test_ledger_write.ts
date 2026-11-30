// Editing the ledger keeps everything the edit is not about — including entries the parser skips.

import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { isLedgerEntry, parseLedger } from "../../src/runtime-plugins/ledger.ts";
import { readLedgerForWrite, withLedgerEntry, withoutLedgerEntry, writeLedger } from "../../src/runtime-plugins/ledgerWrite.ts";

const entry = (name: string, version = "1.0.0") => ({ name, version, tgz: `${name}-${version}.tgz`, installedAt: "2026-11-30T00:00:00.000Z" });
const foreign: unknown[] = [{ name: "hand-written" }, null, "x", entry("other"), { note: "kept" }];

describe("withLedgerEntry / withoutLedgerEntry", () => {
  it("appends a new entry and keeps every foreign value as it was", () => {
    const next = entry("@x/new");
    assert.deepEqual(withLedgerEntry(foreign, next), [...foreign, next]);
  });

  it("replaces an entry of the same name in place, once", () => {
    const raw = [entry("a"), entry("b"), entry("c")];
    assert.deepEqual(withLedgerEntry(raw, entry("b", "2.0.0")), [entry("a"), entry("b", "2.0.0"), entry("c")]);
  });

  it("removes every entry of a name, and nothing else", () => {
    const raw = [entry("a"), ...foreign, entry("a", "0.9.0")];
    assert.deepEqual(withoutLedgerEntry(raw, "a"), foreign);
    assert.deepEqual(withoutLedgerEntry(raw, "missing"), raw);
  });

  it("never matches a name through the prototype", () => {
    const raw: unknown[] = [Object.create({ name: "proto" })];
    assert.equal(withoutLedgerEntry(raw, "proto").length, 1);
    assert.deepEqual(withLedgerEntry(raw, entry("proto")), [...raw, entry("proto")]);
    assert.deepEqual(withLedgerEntry([], entry("constructor")), [entry("constructor")]);
  });
});

describe("the optional source field", () => {
  it("is accepted as a string or absent, and refused as anything else", () => {
    assert.equal(isLedgerEntry({ ...entry("a"), source: "npm:a@1.0.0" }), true);
    assert.equal(isLedgerEntry(entry("a")), true);
    for (const source of [3, null, {}, ["npm:a"]]) assert.equal(isLedgerEntry({ ...entry("a"), source }), false, JSON.stringify(source));
    assert.deepEqual(parseLedger([{ ...entry("a"), source: "github:o/r#v1" }]), [{ ...entry("a"), source: "github:o/r#v1" }]);
  });
});

function tempLedger(context: TestContext, content?: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), "ledger-write-"));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  const ledgerPath = path.join(dir, "plugins.json");
  if (content !== undefined) writeFileSync(ledgerPath, content);
  return ledgerPath;
}

describe("readLedgerForWrite / writeLedger", () => {
  it("reads a missing ledger as empty", async (context) => {
    assert.deepEqual(await readLedgerForWrite(tempLedger(context)), { ok: true, raw: [] });
  });

  it("refuses a ledger that is not a JSON array, and leaves it untouched", async (context) => {
    for (const content of ['{"name":"a"}', "{ broken", "null"]) {
      const ledgerPath = tempLedger(context, content);
      const read = await readLedgerForWrite(ledgerPath);
      assert.equal(read.ok, false, content);
      assert.equal(readFileSync(ledgerPath, "utf-8"), content);
    }
  });

  it("writes what it was given and reads it back", async (context) => {
    const ledgerPath = tempLedger(context, "[]");
    const raw = withLedgerEntry(foreign, entry("a"));
    await writeLedger(ledgerPath, raw);
    assert.deepEqual(await readLedgerForWrite(ledgerPath), { ok: true, raw: JSON.parse(JSON.stringify(raw)) });
  });
});
