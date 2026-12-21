import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
  lstatSync,
  linkSync,
} from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { writeFileAtomic, writeFileAtomicSync } from "../../src/files/atomic.js";
import { isErrorWithCode } from "@mulmoclaude/common";
import { configureWorkspaceBoundary, workspaceEntryPath, WorkspaceEscapeError, workspaceFolderPath } from "../../src/files/workspaceBoundary.js";
import {
  appendFileAtPath,
  assertAppendableAtPath,
  copyFileAtPath,
  copyFileAtPathSync,
  createFileAtPath,
  readTextAtPath,
  readTextAtPathSync,
  writeFileAtPath,
} from "../../src/files/workspaceWrite.js";

// `junction` needs no privilege on Windows and is ignored elsewhere.
const linkDir = (target: string, linkPath: string): void => symlinkSync(target, linkPath, "junction");
const IS_WINDOWS = process.platform === "win32";

let workspace = "";
let host = "";
const inWorkspace = (...parts: string[]): string => path.join(workspace, ...parts);
const inHost = (...parts: string[]): string => path.join(host, ...parts);

const WRITERS: readonly [string, (filePath: string) => Promise<void>][] = [
  ["writeFileAtomic", async (filePath) => writeFileAtomic(filePath, "new")],
  ["writeFileAtomicSync", async (filePath) => writeFileAtomicSync(filePath, "new")],
  ["appendFileAtPath", async (filePath) => appendFileAtPath(filePath, "new")],
  ["createFileAtPath", async (filePath) => createFileAtPath(filePath, "new")],
  ["copyFileAtPath", async (filePath) => copyFileAtPath(inWorkspace("source.txt"), filePath)],
  ["writeFileAtPath", async (filePath) => writeFileAtPath(filePath, "new")],
  ["copyFileAtPathSync", async (filePath) => copyFileAtPathSync(inWorkspace("source.txt"), filePath)],
];

// More than two pieces of the copy, and not a whole number of them.
const LARGE_COPY_BYTES = 2 * 1024 * 1024 + 12345;
const COPY_CHUNK_BYTES = 1024 * 1024;
// A multiplicative hash, so no stretch of the file repeats another and a chunk copied twice cannot pass.
const HASH_MULTIPLIER = 2654435761;
const HIGH_BYTE_SHIFT = 24;
const largeCopyBytes = (): Buffer =>
  Buffer.from(Array.from({ length: LARGE_COPY_BYTES }, (_unused, index) => Math.imul(index, HASH_MULTIPLIER) >>> HIGH_BYTE_SHIFT));
const COPIED_MODE = 0o640;
const PERMISSION_BITS = 0o777;

/** The writers that do not replace a link standing in the file's own place. */
const LINK_IN_PLACE: Record<string, string> = { appendFileAtPath: "refused", createFileAtPath: "EEXIST" };

describe("workspace boundary", () => {
  beforeEach(() => {
    workspace = realpathSync.native(mkdtempSync(path.join(tmpdir(), "boundary-ws-")));
    host = realpathSync.native(mkdtempSync(path.join(tmpdir(), "boundary-host-")));
    writeFileSync(inHost("private.json"), "host");
    writeFileSync(inWorkspace("source.txt"), "new");
    configureWorkspaceBoundary({ root: workspace, enforced: () => true });
  });

  afterEach(() => {
    configureWorkspaceBoundary(null);
    [workspace, host].forEach((dir) => rmSync(dir, { recursive: true, force: true }));
  });

  it("copies a file larger than one piece byte for byte, with its permissions, between any two ends", async () => {
    const large = largeCopyBytes();
    assert.ok(!large.subarray(0, COPY_CHUNK_BYTES).equals(large.subarray(COPY_CHUNK_BYTES, 2 * COPY_CHUNK_BYTES)), "the pieces must differ");
    writeFileSync(inWorkspace("large.bin"), large);
    chmodSync(inWorkspace("large.bin"), COPIED_MODE);
    writeFileSync(inHost("large.bin"), large);
    chmodSync(inHost("large.bin"), COPIED_MODE);
    await copyFileAtPath(inWorkspace("large.bin"), inWorkspace("a.bin"));
    copyFileAtPathSync(inWorkspace("large.bin"), inWorkspace("b.bin"));
    await copyFileAtPath(inWorkspace("large.bin"), inHost("c.bin"));
    copyFileAtPathSync(inWorkspace("large.bin"), inHost("d.bin"));
    await copyFileAtPath(inHost("large.bin"), inWorkspace("e.bin"));
    copyFileAtPathSync(inHost("large.bin"), inWorkspace("f.bin"));
    [inWorkspace("a.bin"), inWorkspace("b.bin"), inHost("c.bin"), inHost("d.bin"), inWorkspace("e.bin"), inWorkspace("f.bin")].forEach((copied) => {
      assert.ok(readFileSync(copied).equals(large), copied);
      if (!IS_WINDOWS) assert.equal(statSync(copied).mode & PERMISSION_BITS, COPIED_MODE, copied);
    });
  });

  it("leaves a file whole when it is copied onto another name for itself outside the workspace", async () => {
    writeFileSync(inWorkspace("same.txt"), "kept");
    linkSync(inWorkspace("same.txt"), inHost("alias-a.txt"));
    linkSync(inWorkspace("same.txt"), inHost("alias-b.txt"));
    await copyFileAtPath(inWorkspace("same.txt"), inHost("alias-a.txt"));
    copyFileAtPathSync(inWorkspace("same.txt"), inHost("alias-b.txt"));
    assert.equal(readFileSync(inWorkspace("same.txt"), "utf-8"), "kept");
  });

  it("leaves a file whole when the outside destination is a link to it", { skip: IS_WINDOWS }, async () => {
    writeFileSync(inWorkspace("same.txt"), "kept");
    symlinkSync(inWorkspace("same.txt"), inHost("link-a.txt"));
    symlinkSync(inWorkspace("same.txt"), inHost("link-b.txt"));
    await copyFileAtPath(inWorkspace("same.txt"), inHost("link-a.txt"));
    copyFileAtPathSync(inWorkspace("same.txt"), inHost("link-b.txt"));
    assert.equal(readFileSync(inWorkspace("same.txt"), "utf-8"), "kept");
  });

  it("replaces a longer outside file entirely, as copyFile does", async () => {
    writeFileSync(inHost("longer.txt"), "a much longer earlier content");
    writeFileSync(inHost("longer-sync.txt"), "a much longer earlier content");
    await copyFileAtPath(inWorkspace("source.txt"), inHost("longer.txt"));
    copyFileAtPathSync(inWorkspace("source.txt"), inHost("longer-sync.txt"));
    assert.equal(readFileSync(inHost("longer.txt"), "utf-8"), "new");
    assert.equal(readFileSync(inHost("longer-sync.txt"), "utf-8"), "new");
  });

  WRITERS.forEach(([name, write]) => {
    it(`${name}: writes a file inside, creating its folders`, async () => {
      await write(inWorkspace("a", "b", "file.txt"));
      assert.equal(readFileSync(inWorkspace("a", "b", "file.txt"), "utf-8"), "new");
      assert.deepEqual(readdirSync(inWorkspace("a", "b")), ["file.txt"]);
    });

    it(`${name}: refuses a folder linked out of the workspace`, async () => {
      linkDir(host, inWorkspace("out"));
      await assert.rejects(write(inWorkspace("out", "private.json")), WorkspaceEscapeError);
      await assert.rejects(write(inWorkspace("out", "deeper", "file.txt")), WorkspaceEscapeError);
      assert.deepEqual(readdirSync(host), ["private.json"]);
      assert.equal(readFileSync(inHost("private.json"), "utf-8"), "host");
    });

    it(`${name}: refuses a path that goes back through a name or names no file, changing nothing`, async () => {
      mkdirSync(inWorkspace("docs", "sub"), { recursive: true });
      mkdirSync(inWorkspace("refs"));
      linkDir(inWorkspace("docs", "sub"), inWorkspace("refs", "current"));
      writeFileSync(inWorkspace("refs", "out"), "existing");
      writeFileSync(inWorkspace("file"), "kept");
      const spelled = [
        [inWorkspace("refs", "current"), "..", "out"],
        [inWorkspace("file"), ""],
        [inWorkspace("file"), "."],
        [inWorkspace("file"), "..", "refs", "out"],
      ].map((parts) => parts.join(path.sep));
      await Promise.all(spelled.map((filePath) => assert.rejects(write(filePath), WorkspaceEscapeError, filePath)));
      assert.equal(readFileSync(inWorkspace("refs", "out"), "utf-8"), "existing");
      assert.equal(readFileSync(inWorkspace("file"), "utf-8"), "kept");
      assert.equal(existsSync(inWorkspace("docs", "out")), false);
    });

    it(`${name}: refuses a folder that is a dangling link`, async () => {
      linkDir(inHost("later"), inWorkspace("dangling"));
      await assert.rejects(write(inWorkspace("dangling", "file.txt")), WorkspaceEscapeError);
      assert.equal(existsSync(inHost("later")), false);
    });

    it(`${name}: never writes through a link in the file's own place`, { skip: IS_WINDOWS }, async () => {
      symlinkSync(inHost("private.json"), inWorkspace("leaf.json"));
      const outcome = await write(inWorkspace("leaf.json")).then(
        () => "replaced",
        (err: unknown) => (err instanceof WorkspaceEscapeError ? "refused" : isErrorWithCode(err) && err.code),
      );
      assert.equal(outcome, LINK_IN_PLACE[name] ?? "replaced");
      assert.equal(readFileSync(inHost("private.json"), "utf-8"), "host");
      assert.equal(lstatSync(inWorkspace("leaf.json")).isSymbolicLink(), outcome !== "replaced");
      if (outcome === "replaced") assert.equal(readFileSync(inWorkspace("leaf.json"), "utf-8"), "new");
    });

    it(`${name}: follows a folder linked to another place inside`, async () => {
      mkdirSync(inWorkspace("real"));
      linkDir(inWorkspace("real"), inWorkspace("alias"));
      await write(inWorkspace("alias", "file.txt"));
      assert.equal(readFileSync(inWorkspace("real", "file.txt"), "utf-8"), "new");
    });

    it(`${name}: leaves a link out working while the boundary is not enforced`, async () => {
      configureWorkspaceBoundary({ root: workspace, enforced: () => false });
      linkDir(host, inWorkspace("out"));
      await write(inWorkspace("out", "file.txt"));
      assert.equal(readFileSync(inHost("file.txt"), "utf-8"), "new");
    });

    it(`${name}: leaves a path outside the workspace alone`, async () => {
      await write(inHost("state.txt"));
      assert.equal(readFileSync(inHost("state.txt"), "utf-8"), "new");
    });
  });

  // Windows refuses to rename a folder while a file in it is open, so the swap cannot happen there.
  const swapImpossible = process.platform === "win32";
  it("the sync write puts no byte outside when its folder is swapped for a link before the staging file is checked", { skip: swapImpossible }, () => {
    mkdirSync(inWorkspace("dir"));
    const looks: number[] = [];
    const swapOnSecondLook = (): boolean => {
      looks.push(looks.length);
      if (looks.length === 2) {
        renameSync(inWorkspace("dir"), inWorkspace("moved"));
        linkDir(host, inWorkspace("dir"));
      }
      return true;
    };
    configureWorkspaceBoundary({ root: workspace, enforced: swapOnSecondLook });
    assert.throws(() => writeFileAtomicSync(inWorkspace("dir", "private.json"), "new"), WorkspaceEscapeError);
    assert.equal(looks.length, 2);
    readdirSync(inWorkspace("moved")).forEach((left) => assert.equal(readFileSync(inWorkspace("moved", left), "utf-8"), ""));
    assert.deepEqual(readdirSync(host), ["private.json"]);
    assert.equal(readFileSync(inHost("private.json"), "utf-8"), "host");
  });

  it("ignores a fixed staging name, so a file already under it is left alone", async () => {
    writeFileSync(inWorkspace("state.json.tmp"), "theirs");
    await writeFileAtomic(inWorkspace("state.json"), "new", { uniqueTmp: false });
    assert.deepEqual([readFileSync(inWorkspace("state.json"), "utf-8"), readFileSync(inWorkspace("state.json.tmp"), "utf-8")], ["new", "theirs"]);
  });

  it("appends to what is there, and an exclusive create refuses a taken name", async () => {
    await appendFileAtPath(inWorkspace("log.jsonl"), "1\n");
    await appendFileAtPath(inWorkspace("log.jsonl"), "2\n");
    assert.equal(readFileSync(inWorkspace("log.jsonl"), "utf-8"), "1\n2\n");
    await assert.rejects(createFileAtPath(inWorkspace("log.jsonl"), "x"), { code: "EEXIST" });
  });

  it("appends through a link to a file inside, as appendFile does", { skip: IS_WINDOWS }, async () => {
    writeFileSync(inWorkspace("real.log"), "1\n");
    symlinkSync(inWorkspace("real.log"), inWorkspace("alias.log"));
    await appendFileAtPath(inWorkspace("alias.log"), "2\n");
    assert.equal(readFileSync(inWorkspace("real.log"), "utf-8"), "1\n2\n");
    symlinkSync(inHost("later.log"), inWorkspace("dangling.log"));
    await assert.rejects(appendFileAtPath(inWorkspace("dangling.log"), "x"), WorkspaceEscapeError);
    assert.equal(existsSync(inHost("later.log")), false);
  });

  it("refuses an append through a link to the workspace folder itself, before anything is written", { skip: IS_WINDOWS }, async () => {
    symlinkSync(workspace, inWorkspace("root.log"));
    assert.throws(() => assertAppendableAtPath(inWorkspace("root.log")), WorkspaceEscapeError);
    await assert.rejects(appendFileAtPath(inWorkspace("root.log"), "x"), WorkspaceEscapeError);
  });

  it("writes in place through a link while the boundary is off", { skip: IS_WINDOWS }, async () => {
    configureWorkspaceBoundary(null);
    symlinkSync(inHost("private.json"), inWorkspace("leaf.json"));
    await writeFileAtPath(inWorkspace("leaf.json"), "new");
    assert.equal(readFileSync(inHost("private.json"), "utf-8"), "new");
  });

  it("keeps the permissions a write asks for, and a copy carries them whatever the umask", { skip: IS_WINDOWS }, async () => {
    const permissions = (filePath: string): number => statSync(filePath).mode & 0o777;
    const previousUmask = process.umask(0o077);
    try {
      chmodSync(inWorkspace("source.txt"), 0o755);
      await writeFileAtomic(inWorkspace("a"), "x", { mode: 0o400 });
      writeFileAtomicSync(inWorkspace("b"), "x", { mode: 0o400 });
      await copyFileAtPath(inWorkspace("source.txt"), inWorkspace("c"));
      copyFileAtPathSync(inWorkspace("source.txt"), inWorkspace("d"));
      await copyFileAtPath(inWorkspace("source.txt"), inHost("e"));
      copyFileAtPathSync(inWorkspace("source.txt"), inHost("f"));
      assert.deepEqual([inWorkspace("a"), inWorkspace("b")].map(permissions), [0o400, 0o400]);
      assert.deepEqual([inWorkspace("c"), inWorkspace("d"), inHost("e"), inHost("f")].map(permissions), [0o755, 0o755, 0o755, 0o755]);
    } finally {
      process.umask(previousUmask);
    }
  });

  it("copies and reads nothing that a link inside brings in from outside", { skip: IS_WINDOWS }, async () => {
    symlinkSync(inHost("private.json"), inWorkspace("leak.json"));
    linkDir(host, inWorkspace("out"));
    for (const source of [inWorkspace("leak.json"), inWorkspace("out", "private.json")]) {
      assert.throws(() => copyFileAtPathSync(source, inWorkspace("copied.json")));
      assert.throws(() => readTextAtPathSync(source));
      await assert.rejects(copyFileAtPath(source, inWorkspace("copied.json")));
      await assert.rejects(readTextAtPath(source));
    }
    assert.equal(existsSync(inWorkspace("copied.json")), false);
    assert.equal(readTextAtPathSync(inWorkspace("source.txt")), "new");
    assert.equal(await readTextAtPath(inWorkspace("source.txt")), "new");
  });

  it("workspaceFolderPath refuses a folder that is itself a link out or a link to nothing", () => {
    linkDir(host, inWorkspace("out"));
    linkDir(inHost("later"), inWorkspace("dangling"));
    mkdirSync(inWorkspace("real"));
    linkDir(inWorkspace("real"), inWorkspace("alias"));
    ["out", "dangling"].forEach((name) => assert.throws(() => workspaceFolderPath(inWorkspace(name)), WorkspaceEscapeError));
    assert.equal(workspaceFolderPath(inWorkspace("alias")), inWorkspace("real"));
    assert.equal(workspaceFolderPath(inWorkspace("a", "b")), inWorkspace("a", "b"));
    assert.equal(workspaceFolderPath(workspace), workspace);
    assert.equal(workspaceFolderPath(host), host);
    configureWorkspaceBoundary(null);
    ["out", "dangling"].forEach((name) => assert.equal(workspaceFolderPath(inWorkspace(name)), inWorkspace(name)));
  });

  it("workspaceEntryPath names the entry itself, so a link is removed and its target is not", () => {
    linkDir(host, inWorkspace("out"));
    rmSync(workspaceEntryPath(inWorkspace("out")), { recursive: true, force: true });
    assert.equal(existsSync(inWorkspace("out")), false);
    assert.equal(readFileSync(inHost("private.json"), "utf-8"), "host");
  });

  it("workspaceEntryPath refuses an entry in a folder that leads outside, however the workspace is spelled", () => {
    linkDir(host, inWorkspace("out"));
    const alias = `${workspace}-alias`;
    linkDir(workspace, alias);
    try {
      assert.throws(() => workspaceEntryPath(inWorkspace("out", "private.json")), WorkspaceEscapeError);
      configureWorkspaceBoundary({ root: alias, enforced: () => true });
      [alias, workspace].forEach((root) => assert.throws(() => workspaceEntryPath(path.join(root, "out", "private.json")), WorkspaceEscapeError));
      assert.equal(workspaceEntryPath(path.join(alias, "a", "b")), inWorkspace("a", "b"));
    } finally {
      rmSync(alias, { recursive: true, force: true });
    }
  });

  it("workspaceFolderPath sees the spelling it is given, and keeps a trailing separator working", () => {
    mkdirSync(inWorkspace("docs", "sub"), { recursive: true });
    mkdirSync(inWorkspace("refs"));
    linkDir(inWorkspace("docs", "sub"), inWorkspace("refs", "current"));
    assert.throws(() => workspaceFolderPath([inWorkspace("refs", "current"), ".."].join(path.sep)), WorkspaceEscapeError);
    assert.equal(workspaceFolderPath(`${inWorkspace("docs")}${path.sep}`), inWorkspace("docs"));
    assert.equal(workspaceFolderPath(inWorkspace("refs", "current")), inWorkspace("docs", "sub"));
  });

  it("readTextAtPath refuses a path that goes back through a name", async () => {
    mkdirSync(inWorkspace("docs", "sub"), { recursive: true });
    mkdirSync(inWorkspace("refs"));
    linkDir(inWorkspace("docs", "sub"), inWorkspace("refs", "current"));
    writeFileSync(inWorkspace("refs", "out"), "other");
    await assert.rejects(readTextAtPath([inWorkspace("refs", "current"), "..", "out"].join(path.sep)), WorkspaceEscapeError);
  });

  it("workspaceEntryPath returns the workspace itself, a path outside it, and every path with no boundary unchanged", () => {
    assert.equal(workspaceEntryPath(workspace), workspace);
    assert.equal(workspaceEntryPath(inHost("x")), inHost("x"));
    assert.equal(workspaceEntryPath(`${workspace}-sibling`), `${workspace}-sibling`);
    configureWorkspaceBoundary(null);
    assert.equal(workspaceEntryPath("relative/x"), "relative/x");
  });
});
