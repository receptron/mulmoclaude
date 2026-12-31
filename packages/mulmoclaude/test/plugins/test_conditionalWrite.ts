import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, promises, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { isWriteConflictError, type FileOps, type WriteExpectation } from "gui-chat-protocol";
import { makeConfinedFileOps } from "../../server/plugins/confined-file-ops.js";
import { withDirectoryLock } from "../../server/utils/files/directory-lock.js";
import { startWhileHeld } from "../helpers/heldDirectory.js";

const CONTENDERS = 20;
const sha256 = (content: string | Uint8Array): string => createHash("sha256").update(content).digest("hex");
const contenders = Array.from({ length: CONTENDERS }, (_unused, index) => `writer ${index}`);

/** Asked of a file made for it: the temp folder's own path may have no letter whose case can change. */
const foldsCase = (): boolean => {
  const probe = mkdtempSync(path.join(tmpdir(), "folds-case-"));
  writeFileSync(path.join(probe, "name"), "");
  const folds = existsSync(path.join(probe, "NAME"));
  rmSync(probe, { recursive: true, force: true });
  return folds;
};

let base = "";
let root = "";
let ops: FileOps;

const onDisk = (rel: string): string => readFileSync(path.join(root, rel), "utf8");
const writeIf = async (rel: string, content: string | Uint8Array, expect: WriteExpectation, files = ops) => {
  assert.ok(files.writeIf);
  return files.writeIf(rel, content, expect);
};
const conflicts = async (attempt: Promise<unknown>): Promise<void> => assert.rejects(attempt, isWriteConflictError);

/** What the only attempt to succeed wrote; throws unless there is exactly one and every other lost with a conflict. */
const onlyWinner = (results: PromiseSettledResult<{ sha256: string }>[]): string | undefined => {
  results.forEach((result) => assert.ok(result.status === "fulfilled" || isWriteConflictError(result.reason)));
  const winners = contenders.filter((_content, index) => results[index]?.status === "fulfilled");
  assert.equal(winners.length, 1);
  return winners[0];
};

describe("FileOps.writeIf", () => {
  beforeEach(() => {
    base = mkdtempSync(path.join(tmpdir(), "write-if-"));
    root = path.join(base, "artifacts");
    ops = makeConfinedFileOps({ root, trustedRoot: base });
    mkdirSync(path.join(root, "data"), { recursive: true });
  });
  afterEach(() => rmSync(base, { recursive: true, force: true }));

  it("creates an absent file with its parents and returns the hash of the stored bytes", async () => {
    const contents: (string | Uint8Array)[] = ["a,b\n1,2\n", "", "日本語", new Uint8Array([0, 255, 254, 10])];
    for (const [index, content] of contents.entries()) {
      const rel = `new/${index}/file.csv`;
      const stored = await writeIf(rel, content, "absent");
      assert.equal(stored.sha256, sha256(content));
      assert.equal(sha256(readFileSync(path.join(root, rel))), stored.sha256);
    }
  });

  it("refuses 'absent' when anything has the name, changing nothing", async () => {
    writeFileSync(path.join(root, "data", "file.csv"), "old");
    mkdirSync(path.join(root, "data", "folder.csv"));
    await conflicts(writeIf("data/file.csv", "new", "absent"));
    await conflicts(writeIf("data/folder.csv", "new", "absent"));
    assert.equal(onDisk("data/file.csv"), "old");
    assert.deepEqual(readdirSync(path.join(root, "data")).sort(), ["file.csv", "folder.csv"]);
  });

  it("replaces the file its hash names, and the returned hash is the next expectation", async () => {
    const first = await writeIf("data/a.json", "one", "absent");
    const second = await writeIf("data/a.json", "two", first);
    await writeIf("data/a.json", "three", second);
    assert.equal(onDisk("data/a.json"), "three");
    await conflicts(writeIf("data/a.json", "late", first));
    assert.equal(onDisk("data/a.json"), "three");
  });

  it("refuses a hash when the file is missing, a folder, or holds other bytes", async () => {
    writeFileSync(path.join(root, "data", "a.json"), "stored");
    mkdirSync(path.join(root, "data", "folder"));
    await conflicts(writeIf("data/none.json", "x", { sha256: sha256("") }));
    await conflicts(writeIf("data/folder", "x", { sha256: sha256("") }));
    await conflicts(writeIf("data/a.json", "x", { sha256: sha256("other") }));
    assert.equal(existsSync(path.join(root, "data", "none.json")), false);
    assert.equal(onDisk("data/a.json"), "stored");
  });

  it("lets one of many simultaneous creates win", async () => {
    const attempts = contenders.map((content) => writeIf("data/a.csv", content, "absent"));
    assert.equal(onlyWinner(await Promise.allSettled(attempts)), onDisk("data/a.csv"));
  });

  it("lets one of many simultaneous replacements win, across separately made FileOps", async () => {
    const token = await writeIf("data/a.csv", "start", "absent");
    const attempts = contenders.map((content) => writeIf("data/a.csv", content, token, makeConfinedFileOps({ root, trustedRoot: base })));
    assert.equal(onlyWinner(await Promise.allSettled(attempts)), onDisk("data/a.csv"));
  });

  it("treats a path through an in-root folder link as the same file", async () => {
    symlinkSync(path.join(root, "data"), path.join(root, "alias"), "junction");
    const attempts = contenders.map((content, index) => writeIf(`${index % 2 === 0 ? "data" : "alias"}/a.csv`, content, "absent"));
    assert.equal(onlyWinner(await Promise.allSettled(attempts)), onDisk("data/a.csv"));
  });

  it("treats names the file system folds together as the same file", { skip: !foldsCase() }, async () => {
    const attempts = contenders.map((content, index) => writeIf(index % 2 === 0 ? "data/a.csv" : "data/A.CSV", content, "absent"));
    assert.equal(onlyWinner(await Promise.allSettled(attempts)), onDisk("data/a.csv"));
  });

  it("makes every write and delete wait for the directory's lock", async () => {
    const data = path.join(root, "data");
    const token = await writeIf("data/a.csv", "start", "absent");
    const operations: [() => Promise<unknown>, string | null][] = [
      [() => writeIf("data/a.csv", "conditional", token), "conditional"],
      [() => ops.write("data/a.csv", "plain"), "plain"],
      [() => ops.unlink("data/a.csv"), null],
    ];
    for (const [operation, expected] of operations) {
      const before = onDisk("data/a.csv");
      const outcome = await startWhileHeld(data, operation, () => {
        assert.deepEqual(readdirSync(data), ["a.csv"]);
        assert.equal(onDisk("data/a.csv"), before);
      });
      assert.equal(outcome.status, "fulfilled");
      assert.equal(existsSync(path.join(data, "a.csv")) ? onDisk("data/a.csv") : null, expected);
    }
  });

  it("compares the file it would replace, not the one a folder link leads to by then", async () => {
    const link = path.join(root, "alias");
    ["one", "two"].forEach((name) => {
      mkdirSync(path.join(root, name));
      writeFileSync(path.join(root, name, "a.csv"), name);
    });
    symlinkSync(path.join(root, "one"), link, "junction");
    const outcome = await startWhileHeld(
      path.join(root, "one"),
      () => writeIf("alias/a.csv", "new", { sha256: sha256("two") }),
      () => {
        rmSync(link);
        symlinkSync(path.join(root, "two"), link, "junction");
      },
    );
    assert.ok(outcome.status === "rejected" && isWriteConflictError(outcome.reason));
    assert.equal(onDisk("one/a.csv"), "one");
    assert.equal(onDisk("two/a.csv"), "two");
  });

  it("refuses when another folder takes the directory's place during the wait", async () => {
    const data = path.join(root, "data");
    const ran: string[] = [];
    const outcome = await startWhileHeld(
      data,
      () => withDirectoryLock(data, async () => ran.push("ran")),
      () => {
        renameSync(data, path.join(root, "moved"));
        mkdirSync(data);
      },
    );
    assert.equal(outcome.status, "rejected");
    assert.deepEqual(ran, []);
  });

  it("refuses when another folder takes the directory's place after the comparison read the file", async () => {
    const data = path.join(root, "data");
    const { sha256: stored } = await writeIf("data/a.csv", "one", "absent");
    const swaps: string[] = [];
    // Read once the stored file is hashed, so the swap lands between the comparison and the write.
    const expectation = {
      get sha256(): string {
        swaps.push("swapped");
        renameSync(data, path.join(root, "moved"));
        mkdirSync(data);
        writeFileSync(path.join(data, "a.csv"), "other");
        return stored;
      },
    };
    await assert.rejects(writeIf("data/a.csv", "new", expectation), /replaced by another folder/);
    assert.deepEqual(swaps, ["swapped"]);
    assert.equal(onDisk("data/a.csv"), "other");
    assert.deepEqual(readdirSync(data), ["a.csv"]);
  });

  it("leaves no folder behind when a hash names a file that is not there", async () => {
    await conflicts(writeIf("unused/nested/a.csv", "x", { sha256: sha256("") }));
    assert.equal(existsSync(path.join(root, "unused")), false);
    const unmade = path.join(base, "unmade");
    await conflicts(writeIf("a.csv", "x", { sha256: sha256("") }, makeConfinedFileOps({ root: unmade, trustedRoot: base })));
    assert.equal(existsSync(unmade), false);
  });

  it("never tries to make a folder when given a hash, even for a file that is there", async (context) => {
    const token = await writeIf("data/a.csv", "one", "absent");
    const made = context.mock.method(promises, "mkdir");
    syncBuiltinESMExports();
    try {
      await writeIf("data/a.csv", "two", token);
      assert.equal(made.mock.callCount(), 0);
      await ops.write("data/a.csv", "three");
      assert.notEqual(made.mock.callCount(), 0, "the mock does not see the folders a plain write makes");
    } finally {
      made.mock.restore();
      syncBuiltinESMExports();
    }
  });

  it("refuses a missing expectation instead of writing unconditionally", async () => {
    await writeIf("data/a.csv", "old", "absent");
    // What a plugin written in plain JavaScript can send.
    await assert.rejects(async () => Reflect.apply(ops.writeIf ?? assert.fail, ops, ["data/a.csv", "new", undefined]));
    assert.equal(onDisk("data/a.csv"), "old");
  });

  it("stores and hashes the bytes it was given, even if the caller reuses the buffer", async () => {
    const buffer = new TextEncoder().encode("before");
    const pending = writeIf("data/a.csv", buffer, "absent");
    buffer.fill(0);
    assert.equal((await pending).sha256, sha256("before"));
    assert.equal(onDisk("data/a.csv"), "before");
  });

  it("does not write over a link: 'absent' loses, a hash is refused", { skip: process.platform === "win32" }, async () => {
    writeFileSync(path.join(root, "data", "real.csv"), "real");
    symlinkSync(path.join(root, "data", "real.csv"), path.join(root, "data", "link.csv"));
    symlinkSync(path.join(base, "nowhere"), path.join(root, "data", "dangling.csv"));
    await conflicts(writeIf("data/link.csv", "x", "absent"));
    await conflicts(writeIf("data/dangling.csv", "x", "absent"));
    await assert.rejects(writeIf("data/link.csv", "x", { sha256: sha256("real") }), /over a link/);
    assert.equal(onDisk("data/real.csv"), "real");
  });

  it("stays inside the scope, and says so with an error that is not a conflict", async () => {
    const outside = path.join(base, "outside");
    mkdirSync(outside);
    symlinkSync(outside, path.join(root, "out"), "junction");
    const refused = (err: unknown): boolean => !isWriteConflictError(err);
    await assert.rejects(writeIf("../outside/a.csv", "x", "absent"), refused);
    await assert.rejects(writeIf("out/a.csv", "x", "absent"), refused);
    assert.deepEqual(readdirSync(outside), []);
  });
});
