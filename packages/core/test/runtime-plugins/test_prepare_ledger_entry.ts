// prepareLedgerEntry: an entry is extracted only when both of its paths stay inside their roots, and a
// complete extract is reused rather than redone.

import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EXTRACT_MARKER } from "../../src/runtime-plugins/extract.ts";
import { prepareLedgerEntry, type RuntimePluginLogger, type RuntimePluginRoots } from "../../src/runtime-plugins/load.ts";

const POSIX_ONLY = process.platform === "win32" ? "builds the fixture tgz with POSIX tar" : false;

interface Fixture {
  roots: RuntimePluginRoots;
  messages: string[];
  log: RuntimePluginLogger;
}

function makeFixture(context: TestContext): Fixture {
  const base = mkdtempSync(path.join(tmpdir(), "prepare-ledger-entry-"));
  context.after(() => rmSync(base, { recursive: true, force: true }));
  const roots = { pluginsDir: path.join(base, "plugins"), cacheDir: path.join(base, "plugins", ".cache") };
  mkdirSync(roots.pluginsDir, { recursive: true });
  const messages: string[] = [];
  const record = (message: string): void => {
    messages.push(message);
  };
  return { roots, messages, log: { info: record, warn: record, error: record } };
}

function writePluginTgz(pluginsDir: string, tgz: string): void {
  const stage = mkdtempSync(path.join(tmpdir(), "prepare-ledger-stage-"));
  mkdirSync(path.join(stage, "package"));
  writeFileSync(path.join(stage, "package", "package.json"), JSON.stringify({ name: "@x/p", version: "1.0.0" }));
  execFileSync("tar", ["-czf", path.join(pluginsDir, tgz), "-C", stage, "package"]);
  rmSync(stage, { recursive: true, force: true });
}

const entry = (fields: Partial<Record<"name" | "version" | "tgz", string>>) => ({
  name: "@x/p",
  version: "1.0.0",
  tgz: "x-p-1.0.0.tgz",
  installedAt: "2026-01-01T00:00:00.000Z",
  ...fields,
});

describe("prepareLedgerEntry", () => {
  it("extracts a valid entry once, strips the package/ prefix, and reuses the complete extract", { skip: POSIX_ONLY }, (context) => {
    const { roots, messages, log } = makeFixture(context);
    writePluginTgz(roots.pluginsDir, "x-p-1.0.0.tgz");
    const cachePath = prepareLedgerEntry(entry({}), roots, log);
    assert.equal(cachePath, path.join(roots.cacheDir, "@x/p", "1.0.0", "x-p-1.0.0"));
    assert.ok(existsSync(path.join(cachePath, "package.json")));
    assert.ok(existsSync(path.join(cachePath, EXTRACT_MARKER)));
    assert.equal(prepareLedgerEntry(entry({}), roots, log), cachePath);
    assert.deepEqual(messages, ["extracted"]);
  });

  it("unpacks two package files of one version into two folders, so each loads its own bytes", { skip: POSIX_ONLY }, (context) => {
    const { roots, log } = makeFixture(context);
    writePluginTgz(roots.pluginsDir, "x-p-1.0.0-aaaaaaaaaaaa.tgz");
    writePluginTgz(roots.pluginsDir, "x-p-1.0.0-bbbbbbbbbbbb.tgz");
    const first = prepareLedgerEntry(entry({ tgz: "x-p-1.0.0-aaaaaaaaaaaa.tgz" }), roots, log);
    const second = prepareLedgerEntry(entry({ tgz: "x-p-1.0.0-bbbbbbbbbbbb.tgz" }), roots, log);
    assert.equal(first, path.join(roots.cacheDir, "@x/p", "1.0.0", "x-p-1.0.0-aaaaaaaaaaaa"));
    assert.equal(second, path.join(roots.cacheDir, "@x/p", "1.0.0", "x-p-1.0.0-bbbbbbbbbbbb"));
    assert.ok(first !== null && existsSync(path.join(first, EXTRACT_MARKER)));
    assert.ok(second !== null && existsSync(path.join(second, EXTRACT_MARKER)));
  });

  it("keys the folder by the file's basename, and refuses a tgz that names no file", (context) => {
    const { roots, messages, log } = makeFixture(context);
    for (const tgz of ["", ".tgz", "..", ".", "sub/..", "./.tgz"]) assert.equal(prepareLedgerEntry(entry({ tgz }), roots, log), null, tgz);
    assert.ok(
      messages.every((message) => message === "ledger entry tgz names no file — skipping" || message.startsWith("ledger entry tgz escapes")),
      messages.join("|"),
    );
    assert.equal(existsSync(roots.cacheDir), false);
  });

  it("refuses an entry whose tgz or cache path leaves its root, before touching the disk", (context) => {
    const { roots, messages, log } = makeFixture(context);
    const escaping = [entry({ tgz: "../outside.tgz" }), entry({ name: "../../escape" }), entry({ version: "../../.." })];
    for (const candidate of escaping) assert.equal(prepareLedgerEntry(candidate, roots, log), null, JSON.stringify(candidate));
    assert.deepEqual(messages, [
      "ledger entry tgz escapes plugins root — skipping",
      "ledger entry escapes plugin cache root — skipping",
      "ledger entry escapes plugin cache root — skipping",
    ]);
    assert.equal(existsSync(roots.cacheDir), false);
  });

  it("reads an absolute tgz name as a name inside the plugins root, not as a path elsewhere", (context) => {
    const { roots, messages, log } = makeFixture(context);
    assert.equal(prepareLedgerEntry(entry({ tgz: "/tmp/absolute.tgz" }), roots, log), null);
    assert.deepEqual(messages, ["tgz missing — skipping"]);
  });

  it("skips a missing tgz, and leaves no partial cache behind when the tgz is not an archive", (context) => {
    const { roots, messages, log } = makeFixture(context);
    assert.equal(prepareLedgerEntry(entry({}), roots, log), null);
    writeFileSync(path.join(roots.pluginsDir, "x-p-1.0.0.tgz"), "not a gzip");
    assert.equal(prepareLedgerEntry(entry({}), roots, log), null);
    assert.deepEqual(messages, ["tgz missing — skipping", "extract failed"]);
    assert.deepEqual(readdirSync(path.join(roots.cacheDir, "@x/p", "1.0.0")), []);
  });
});
