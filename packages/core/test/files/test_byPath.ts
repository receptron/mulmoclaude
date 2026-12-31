// A host that supplies no rule of its own: what the operations do by themselves.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { renameSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createByPathFileOps } from "../../src/files/byPath.js";

const EXTENSIONS = [".md"];

describe("createByPathFileOps", () => {
  let base: string;
  let root: string;
  const opsAt = (rootDir: string, refusesTarget?: (target: string) => boolean) =>
    createByPathFileOps({ rootFor: () => rootDir, extensions: EXTENSIONS, refusesTarget });

  before(async () => {
    base = await mkdtemp(path.join(tmpdir(), "core-by-path-"));
    root = path.join(base, "root");
    await mkdir(root);
    await writeFile(path.join(root, "a.md"), "a");
    await writeFile(path.join(root, ".md"), "nameless");
    await writeFile(path.join(base, "outside.md"), "outside");
    await symlink(root, path.join(base, "root-link"), "dir");
  });

  after(() => rm(base, { recursive: true, force: true }));

  it("reads, stats and overwrites inside a root that is itself a link", async () => {
    const ops = opsAt(path.join(base, "root-link"));
    assert.equal(await ops.read("a.md"), "a");
    assert.equal((await ops.stat("a.md")).size, 1);
    await ops.write("a.md", "b");
    assert.equal(await readFile(path.join(root, "a.md"), "utf-8"), "b");
    await ops.write("a.md", "a");
  });

  it("opens a file outside the root, even when the root is missing or not a folder", async () => {
    const outside = path.join(base, "outside.md");
    const roots = [root, path.join(base, "gone"), path.join(outside, "below-a-file")];
    const texts = await Promise.all(roots.map((rootDir) => opsAt(rootDir).read(outside)));
    assert.deepEqual(texts, ["outside", "outside", "outside"]);
  });

  it("accepts a file whose whole name is the extension", async () => {
    assert.equal(await opsAt(root).read(".md"), "nameless");
  });

  it("reports a missing file as ENOENT and never creates it", async () => {
    const ops = opsAt(root);
    await assert.rejects(ops.stat("gone.md"), { code: "ENOENT" });
    await assert.rejects(ops.write("gone.md", "x"), { code: "ENOENT" });
    assert.equal(await ops.exists("gone.md"), false);
  });

  it("round-trips bytes that are not text", async () => {
    const bytes = new Uint8Array([0, 255, 128, 10]);
    await writeFile(path.join(root, "bytes.md"), "");
    await opsAt(root).write("bytes.md", bytes);
    assert.deepEqual(await opsAt(root).readBytes("bytes.md"), bytes);
  });

  it("refuses to stat a folder named like a document", async () => {
    await mkdir(path.join(root, "folder.md"));
    await assert.rejects(opsAt(root).stat("folder.md"), /no file exists/);
  });

  it("judges a link by the extension of its target, without a host rule", async () => {
    await writeFile(path.join(root, "data.txt"), "data");
    await symlink(path.join(root, "data.txt"), path.join(root, "data.md"));
    assert.equal(await opsAt(root).exists("data.md"), false);
    await assert.rejects(opsAt(root).read("data.md"), /no file exists/);
  });

  it("follows a host that replaces its root", async () => {
    const options = { rootFor: () => path.join(base, "gone"), extensions: EXTENSIONS };
    const ops = createByPathFileOps(options);
    assert.equal(await ops.exists("a.md"), false);
    options.rootFor = () => root;
    assert.equal(await ops.read("a.md"), "a");
  });

  it("asks for the root once per call", async () => {
    const roots = [root, path.join(base, "gone")];
    const nextRoot = (remaining: string[]): string => remaining.shift() ?? assert.fail("asked for the root again");
    const moving = () => createByPathFileOps({ rootFor: () => nextRoot(roots), extensions: EXTENSIONS });
    await moving().stat("a.md");
    assert.equal(roots.length, 1);
    roots.unshift(root);
    await moving().read("a.md");
    assert.equal(roots.length, 1);
    roots.unshift(root);
    await moving().write("a.md", "a");
    assert.equal(roots.length, 1);
  });

  it("keeps the filesystem's own message when a path cannot be looked at", async () => {
    await assert.rejects(opsAt(root).stat("a.md/below.md"), (err: unknown) => err instanceof Error && !err.message.includes("no file exists"));
  });

  it("hands a write to the host's turn-taking, and checks the file again when its turn comes", async () => {
    const real = await realpath(root);
    const file = path.join(root, "turn.md");
    const turns: string[] = [];
    const opsTaking = (onTurn: () => Promise<void>, beforeRename?: () => Promise<void>) =>
      createByPathFileOps({
        rootFor: () => root,
        extensions: EXTENSIONS,
        inTurn: async (directory, replace) => {
          turns.push(directory);
          await onTurn();
          await replace(beforeRename);
        },
      });
    const nothing = async (): Promise<void> => {};
    await writeFile(file, "old");
    await opsTaking(nothing).write("turn.md", "new");
    assert.equal(await readFile(file, "utf-8"), "new");
    await assert.rejects(opsTaking(nothing, () => Promise.reject(new Error("lost the turn"))).write("turn.md", "late"), /lost the turn/);
    assert.equal(await readFile(file, "utf-8"), "new");
    await assert.rejects(opsTaking(() => unlink(file)).write("turn.md", "late"), /no file exists/);
    await assert.rejects(readFile(file), { code: "ENOENT" });
    await assert.rejects(opsTaking(nothing).write("turn.md", "late"), /no file exists/);
    assert.deepEqual(turns, [real, real, real]);
  });

  // The host's rule runs after the path is resolved and before the file is opened.
  it("does not follow a link put in a parent folder's place after the check", async () => {
    const elsewhere = path.join(base, "elsewhere");
    const folder = path.join(root, "folder");
    await mkdir(elsewhere);
    await writeFile(path.join(elsewhere, "x.md"), "elsewhere");
    const swapped = async (act: (ops: ReturnType<typeof opsAt>) => Promise<unknown>): Promise<void> => {
      await mkdir(folder);
      await writeFile(path.join(folder, "x.md"), "inside");
      const ops = opsAt(root, () => {
        renameSync(folder, path.join(root, "moved"));
        symlinkSync(elsewhere, folder, "dir");
        return false;
      });
      await assert.rejects(act(ops));
      await unlink(folder);
      await rm(path.join(root, "moved"), { recursive: true });
    };
    await swapped((ops) => ops.read("folder/x.md"));
    await swapped((ops) => ops.readBytes("folder/x.md"));
    await swapped((ops) => ops.write("folder/x.md", "changed"));
    assert.equal(await readFile(path.join(elsewhere, "x.md"), "utf-8"), "elsewhere");
  });
});
