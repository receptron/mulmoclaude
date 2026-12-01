// prepareLedgerEntry: an entry is extracted only when both of its paths stay inside their roots, and a
// complete extract is reused rather than redone.

import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EXTRACT_MARKER, extractBytesAtomically, publishStaged } from "../../src/runtime-plugins/extract.ts";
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

/** The folder a package file unpacks to: the full sha256 of its bytes, in hex. */
const keyOf = (file: string): string => createHash("sha256").update(readFileSync(file)).digest("hex");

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

describe("reading the package file at load", { skip: POSIX_ONLY }, () => {
  it("refuses a file past the limit, and a FIFO without waiting for a writer", (context) => {
    const { roots, messages, log } = makeFixture(context);
    writeFileSync(path.join(roots.pluginsDir, "huge.tgz"), Buffer.alloc(50 * 1024 * 1024 + 1));
    execFileSync("/usr/bin/mkfifo", [path.join(roots.pluginsDir, "pipe.tgz")]);
    assert.equal(prepareLedgerEntry(entry({ tgz: "huge.tgz" }), roots, log), null);
    assert.equal(prepareLedgerEntry(entry({ tgz: "pipe.tgz" }), roots, log), null);
    assert.deepEqual(messages, Array(2).fill("tgz is not a package file within the size limit — skipping"));
  });
});

describe("extractBytesAtomically", { skip: POSIX_ONLY }, () => {
  function packageBytes(context: TestContext, marker: string): Buffer {
    const { roots } = makeFixture(context);
    writePluginTgz(roots.pluginsDir, "p.tgz", marker);
    return readFileSync(path.join(roots.pluginsDir, "p.tgz"));
  }
  const leftovers = (dir: string) => readdirSync(path.dirname(dir)).filter((name) => name.startsWith("."));

  it("publishes a complete folder, and keeps one another process published first", (context) => {
    const { roots } = makeFixture(context);
    const dest = path.join(roots.cacheDir, "@x/p", "1.0.0", "key");
    extractBytesAtomically(packageBytes(context, "first"), dest);
    assert.ok(existsSync(path.join(dest, EXTRACT_MARKER)));
    extractBytesAtomically(packageBytes(context, "second"), dest);
    assert.match(readFileSync(path.join(dest, "package.json"), "utf-8"), /first/, "a complete folder is never replaced");
    assert.deepEqual(leftovers(dest), [], "no staging folder is left behind");
  });

  it("when another process published first, keeps its folder and drops the staging copy", (context) => {
    const { roots } = makeFixture(context);
    const dest = path.join(roots.cacheDir, "k");
    const staging = path.join(roots.cacheDir, ".k-staging");
    mkdirSync(dest, { recursive: true });
    writeFileSync(path.join(dest, EXTRACT_MARKER), "");
    writeFileSync(path.join(dest, "theirs.js"), "");
    mkdirSync(staging, { recursive: true });
    writeFileSync(path.join(staging, EXTRACT_MARKER), "");
    writeFileSync(path.join(staging, "ours.js"), "");
    publishStaged(staging, dest);
    assert.ok(existsSync(path.join(dest, "theirs.js")), "a folder another process may be reading is never removed");
    assert.equal(existsSync(staging), false);
  });

  it("never removes a folder at the destination: one without its marker is refused, not replaced", (context) => {
    const { roots } = makeFixture(context);
    const dest = path.join(roots.cacheDir, "@x/p", "1.0.0", "key");
    mkdirSync(dest, { recursive: true });
    writeFileSync(path.join(dest, "someone-elses.js"), "");
    assert.throws(() => extractBytesAtomically(packageBytes(context, "whole"), dest));
    assert.ok(existsSync(path.join(dest, "someone-elses.js")), "what is there is left alone");
    assert.deepEqual(leftovers(dest), [], "the staging copy is removed");
  });

  it("leaves every one of several processes preparing the same entry at once with a complete folder", async (context) => {
    const { roots } = makeFixture(context);
    writePluginTgz(roots.pluginsDir, "x-p-1.0.0.tgz", "shared");
    const loadTs = path.resolve("src/runtime-plugins/load.ts");
    const script = `
      import { existsSync } from "node:fs";
      import path from "node:path";
      const { prepareLedgerEntry } = await import(${JSON.stringify(loadTs)});
      const roots = ${JSON.stringify(roots)};
      const log = { info() {}, warn(m) { console.error(m); }, error(m, d) { console.error(m, JSON.stringify(d)); } };
      const cachePath = prepareLedgerEntry({ name: "@x/p", version: "1.0.0", tgz: "x-p-1.0.0.tgz", installedAt: "x" }, roots, log);
      const ok = cachePath !== null && existsSync(path.join(cachePath, "package.json")) && existsSync(path.join(cachePath, ".extract-complete"));
      process.exit(ok ? 0 : 1);`;
    const run = () =>
      new Promise<number | null>((resolve) => {
        const child = spawn(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { stdio: ["ignore", "ignore", "inherit"] });
        child.on("exit", resolve);
      });
    const codes = await Promise.all(Array.from({ length: 6 }, run));
    assert.deepEqual(codes, Array(6).fill(0));
    const versionDir = path.join(roots.cacheDir, "@x/p", "1.0.0");
    assert.equal(readdirSync(versionDir).filter((name) => !name.startsWith(".")).length, 1);
    assert.deepEqual(
      readdirSync(versionDir).filter((name) => name.startsWith(".")),
      [],
      "no staging folder is left behind",
    );
  });
});
