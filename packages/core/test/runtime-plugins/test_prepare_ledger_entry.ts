// prepareLedgerEntry: an entry is extracted only when both of its paths stay inside their roots, and a
// complete extract is reused rather than redone.

import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

function writePluginTgz(pluginsDir: string, tgz: string, marker = ""): void {
  const stage = mkdtempSync(path.join(tmpdir(), "prepare-ledger-stage-"));
  mkdirSync(path.join(stage, "package"));
  writeFileSync(path.join(stage, "package", "package.json"), JSON.stringify({ name: "@x/p", version: "1.0.0", description: marker }));
  execFileSync("tar", ["-czf", path.join(pluginsDir, tgz), "-C", stage, "package"]);
  rmSync(stage, { recursive: true, force: true });
}

/** The folder a package file unpacks to: the first hex digits of its sha256. */
const keyOf = (file: string): string => createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);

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
    assert.equal(cachePath, path.join(roots.cacheDir, "@x/p", "1.0.0", keyOf(path.join(roots.pluginsDir, "x-p-1.0.0.tgz"))));
    assert.ok(existsSync(path.join(cachePath, "package.json")));
    assert.ok(existsSync(path.join(cachePath, EXTRACT_MARKER)));
    assert.equal(prepareLedgerEntry(entry({}), roots, log), cachePath);
    assert.deepEqual(messages, ["extracted"]);
  });

  it("unpacks different bytes of one version into different folders, so each loads its own", { skip: POSIX_ONLY }, (context) => {
    const { roots, log } = makeFixture(context);
    writePluginTgz(roots.pluginsDir, "x-p-1.0.0-aaaaaaaaaaaa.tgz", "first");
    writePluginTgz(roots.pluginsDir, "x-p-1.0.0-bbbbbbbbbbbb.tgz", "second");
    const first = prepareLedgerEntry(entry({ tgz: "x-p-1.0.0-aaaaaaaaaaaa.tgz" }), roots, log);
    const second = prepareLedgerEntry(entry({ tgz: "x-p-1.0.0-bbbbbbbbbbbb.tgz" }), roots, log);
    assert.ok(first !== null && second !== null && first !== second);
    assert.match(readFileSync(path.join(first, "package.json"), "utf-8"), /first/);
    assert.match(readFileSync(path.join(second, "package.json"), "utf-8"), /second/);
  });

  it("keys by the bytes, not the name: two paths with one basename, or one file replaced in place", { skip: POSIX_ONLY }, (context) => {
    const { roots, log } = makeFixture(context);
    mkdirSync(path.join(roots.pluginsDir, "a"));
    mkdirSync(path.join(roots.pluginsDir, "b"));
    writePluginTgz(path.join(roots.pluginsDir, "a"), "foo.tgz", "in a");
    writePluginTgz(path.join(roots.pluginsDir, "b"), "foo.tgz", "in b");
    const fromA = prepareLedgerEntry(entry({ tgz: "a/foo.tgz" }), roots, log);
    const fromB = prepareLedgerEntry(entry({ tgz: "b/foo.tgz" }), roots, log);
    assert.ok(fromA !== null && fromB !== null && fromA !== fromB, "one basename, different bytes");
    // A hand-written entry whose file is overwritten with new bytes: the old extract is not reused.
    writePluginTgz(roots.pluginsDir, "hand.tgz", "before");
    const before = prepareLedgerEntry(entry({ tgz: "hand.tgz" }), roots, log);
    writePluginTgz(roots.pluginsDir, "hand.tgz", "after");
    const after = prepareLedgerEntry(entry({ tgz: "hand.tgz" }), roots, log);
    assert.ok(before !== null && after !== null && before !== after);
    assert.match(readFileSync(path.join(after, "package.json"), "utf-8"), /after/);
  });

  it("skips a tgz that is not a file, before unpacking anything", (context) => {
    const { roots, messages, log } = makeFixture(context);
    mkdirSync(path.join(roots.pluginsDir, "folder.tgz"));
    for (const tgz of ["", ".", "folder.tgz"]) assert.equal(prepareLedgerEntry(entry({ tgz }), roots, log), null, tgz);
    assert.deepEqual(messages, Array(3).fill("tgz is not a package file within the size limit — skipping"));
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
