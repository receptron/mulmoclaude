import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import { replaceDir } from "../../src/files/replaceDir.ts";
import { makeTempDir } from "../helpers/tempDir.js";

// Windows has no such permission on a folder, and root is not held by it.
const READ_ONLY = 0o555;
// A file-name component, in bytes, on the file systems a workspace lives on.
const LONGEST_NAME_BYTES = 255;
// A folder named like a copy an earlier version of the swap set aside: a replacement never looks at it.
const asideOf = (name: string): string => `.mulmoclaude-previous-${name}.0e0e0e0e-0000-4000-8000-000000000000`;
const ignoresPermissions = process.platform === "win32" || process.getuid?.() === 0;

describe("replaceDir", () => {
  const place = { parent: "", dir: "" };
  const write = (text: string) => async (staging: string) => {
    await writeFile(path.join(staging, "a.txt"), text);
    return text;
  };
  const unexpected = { onLeftover: (err: unknown): void => assert.fail(String(err)) };
  const assertOnly = (text: string): void => {
    assert.deepEqual(readdirSync(place.parent), ["out"]);
    assert.deepEqual(readdirSync(place.dir), ["a.txt"]);
    assert.equal(readFileSync(path.join(place.dir, "a.txt"), "utf-8"), text);
  };

  beforeEach(() => {
    place.parent = makeTempDir("replace-dir-");
    place.dir = path.join(place.parent, "out");
  });

  it("creates the folder, then replaces all of it", async () => {
    assert.equal(await replaceDir(place.dir, write("one"), unexpected), "one");
    writeFileSync(path.join(place.dir, "stale.txt"), "stale");
    await replaceDir(place.dir, write("two"), unexpected);
    assertOnly("two");
  });

  const failures: [string, (staging: string) => Promise<void>][] = [
    ["filling fails", () => Promise.reject(new Error("no room"))],
    ["the filled folder cannot be moved in", (staging) => rm(staging, { recursive: true })],
  ];
  failures.forEach(([name, fail]) => {
    it(`keeps the previous folder when ${name}`, async () => {
      await replaceDir(place.dir, write("one"), unexpected);
      await assert.rejects(replaceDir(place.dir, fail, unexpected));
      assertOnly("one");
    });
  });

  it("removes a replaced folder that holds a read-only one, and replaces again", { skip: ignoresPermissions }, async () => {
    await replaceDir(place.dir, write("one"), unexpected);
    mkdirSync(path.join(place.dir, "views"));
    writeFileSync(path.join(place.dir, "views", "a.html"), "a");
    chmodSync(path.join(place.dir, "views"), READ_ONLY);
    await replaceDir(place.dir, write("two"), unexpected);
    await replaceDir(place.dir, write("three"), unexpected);
    assertOnly("three");
  });

  it("leaves what was beside the folder before it ran", async () => {
    mkdirSync(path.join(place.parent, ".mulmoclaude-replacing-out"));
    writeFileSync(path.join(place.parent, ".mulmoclaude-replacing-out", "half.txt"), "theirs");
    assert.equal(await replaceDir(place.dir, write("one"), unexpected), "one");
    assert.deepEqual(readdirSync(place.parent).sort(), [".mulmoclaude-replacing-out", "out"]);
    assert.equal(readFileSync(path.join(place.parent, ".mulmoclaude-replacing-out", "half.txt"), "utf-8"), "theirs");
  });

  [true, false].forEach((mustBeNew) => {
    it(`keeps a folder someone else put at a set-aside name while it filled (mustBeNew: ${mustBeNew})`, async () => {
      const aside = path.join(place.parent, asideOf("out"));
      const fill = async (staging: string): Promise<void> => {
        await write("one")(staging);
        mkdirSync(aside);
        writeFileSync(path.join(aside, "a.txt"), "mine");
      };
      await replaceDir(place.dir, fill, { ...unexpected, mustBeNew });
      assert.equal(readFileSync(path.join(aside, "a.txt"), "utf-8"), "mine");
    });
  });

  it("keeps a file that appeared beside a linked folder while it filled", async () => {
    const target = makeTempDir("replace-dir-target-");
    symlinkSync(target, place.dir, "junction");
    const unrelated = path.join(place.parent, ".mulmoclaude-previous-out");
    const fill = async (staging: string): Promise<void> => {
      await write("one")(staging);
      writeFileSync(unrelated, "unrelated");
    };
    await replaceDir(place.dir, fill, unexpected);
    assert.equal(readFileSync(unrelated, "utf-8"), "unrelated");
    assert.equal(readFileSync(path.join(place.dir, "a.txt"), "utf-8"), "one");
  });

  it("leaves nothing of its own behind when filling fails", async () => {
    await assert.rejects(replaceDir(place.dir, () => Promise.reject(new Error("no room")), unexpected));
    assert.deepEqual(readdirSync(place.parent), []);
  });

  const interruptSwap = (name = asideOf("out")): void => {
    mkdirSync(path.join(place.parent, name));
    writeFileSync(path.join(place.parent, name, "a.txt"), "only copy");
  };

  it("leaves every folder beside it as it was, a copy a crash left aside included, with the folder missing or present", async () => {
    interruptSwap();
    writeFileSync(path.join(place.parent, ".mulmoclaude-previous-out"), "a file");
    const current = [".mulmoclaude-previous-0e0e0e0e-0000-4000-8000-000000000000", ".mulmoclaude-replacing-0e0e0e0e-0000-4000-8000-000000000000"];
    current.forEach((name) => interruptSwap(name));
    await replaceDir(place.dir, write("one"), unexpected);
    await replaceDir(place.dir, write("two"), unexpected);
    assert.deepEqual(readdirSync(place.parent).sort(), [".mulmoclaude-previous-out", ...current, asideOf("out"), "out"].sort());
    current.forEach((name) => assert.equal(readFileSync(path.join(place.parent, name, "a.txt"), "utf-8"), "only copy"));
    assert.equal(readFileSync(path.join(place.parent, asideOf("out"), "a.txt"), "utf-8"), "only copy");
    assert.equal(readFileSync(path.join(place.dir, "a.txt"), "utf-8"), "two");
  });

  it("replaces a folder whose name is as long as a name can be", async () => {
    place.dir = path.join(place.parent, "x".repeat(LONGEST_NAME_BYTES));
    await replaceDir(place.dir, write("one"), unexpected);
    await replaceDir(place.dir, write("two"), unexpected);
    assert.deepEqual(readdirSync(place.parent), [path.basename(place.dir)]);
  });

  it("keeps a folder named like a set-aside copy beside a folder it replaces", async () => {
    await replaceDir(place.dir, write("one"), unexpected);
    interruptSwap();
    await replaceDir(place.dir, write("two"), unexpected);
    assert.deepEqual(readdirSync(place.parent).sort(), [asideOf("out"), "out"]);
    assert.equal(readFileSync(path.join(place.dir, "a.txt"), "utf-8"), "two");
    assert.equal(readFileSync(path.join(place.parent, asideOf("out"), "a.txt"), "utf-8"), "only copy");
  });

  it("keeps a folder that appeared at a name that had to be new", async () => {
    const fill = async (staging: string): Promise<void> => {
      await write("theirs")(staging);
      mkdirSync(place.dir);
      await write("mine")(place.dir);
    };
    await assert.rejects(replaceDir(place.dir, fill, { ...unexpected, mustBeNew: true }), { code: "EEXIST" });
    assertOnly("mine");
  });

  it("reports a name taken by a folder that appears after it was found free as taken, and keeps that folder", async () => {
    const root = realpathSync.native(place.parent);
    const dir = path.join(root, "out");
    const race = { armed: false };
    const fill = async (staging: string): Promise<void> => {
      await write("theirs")(staging);
      race.armed = true;
    };
    const enforced = (): boolean => {
      if (race.armed) {
        race.armed = false;
        mkdirSync(dir);
        writeFileSync(path.join(dir, "a.txt"), "mine");
      }
      return false;
    };
    configureWorkspaceBoundary({ root, enforced });
    try {
      await assert.rejects(replaceDir(dir, fill, { ...unexpected, mustBeNew: true }), { code: "EEXIST" });
    } finally {
      configureWorkspaceBoundary(null);
    }
    assert.equal(readFileSync(path.join(dir, "a.txt"), "utf-8"), "mine");
  });

  it("replaces only the link when the folder is a link into a copy beside it, and keeps the copy", async () => {
    const copy = path.join(place.parent, asideOf("out"));
    mkdirSync(copy);
    writeFileSync(path.join(copy, "a.txt"), "only copy");
    symlinkSync(copy, place.dir, "junction");
    await replaceDir(place.dir, write("new"), unexpected);
    assert.equal(readFileSync(path.join(copy, "a.txt"), "utf-8"), "only copy");
    assert.equal(readFileSync(path.join(place.dir, "a.txt"), "utf-8"), "new");
  });

  it("keeps a folder named like a filling folder, even when the folder is a link into it", async () => {
    const copy = path.join(place.parent, ".mulmoclaude-replacing-out");
    mkdirSync(copy);
    writeFileSync(path.join(copy, "a.txt"), "only copy");
    symlinkSync(copy, place.dir, "junction");
    await replaceDir(place.dir, write("new"), unexpected);
    assert.equal(readFileSync(path.join(copy, "a.txt"), "utf-8"), "only copy");
  });

  it("creates a folder at a name that has to be new", async () => {
    await assert.doesNotReject(replaceDir(place.dir, write("one"), { ...unexpected, mustBeNew: true }));
    assertOnly("one");
  });

  it("moves and removes nothing in a folder that came to lead outside while it was being filled", async () => {
    const root = realpathSync.native(place.parent);
    const outside = realpathSync.native(makeTempDir("replace-dir-outside-"));
    mkdirSync(path.join(root, "sub"));
    await replaceDir(path.join(root, "sub", "out"), write("one"), unexpected);
    mkdirSync(path.join(outside, "out"));
    mkdirSync(path.join(outside, ".mulmoclaude-replacing-out"));
    configureWorkspaceBoundary({ root, enforced: () => true });
    const swapParent = async (): Promise<void> => {
      renameSync(path.join(root, "sub"), path.join(root, "moved"));
      symlinkSync(outside, path.join(root, "sub"), "junction");
    };
    try {
      await assert.rejects(replaceDir(path.join(root, "sub", "out"), swapParent, unexpected), { name: "WorkspaceEscapeError" });
    } finally {
      configureWorkspaceBoundary(null);
    }
    assert.deepEqual(readdirSync(outside).sort(), [".mulmoclaude-replacing-out", "out"]);
  });
});
