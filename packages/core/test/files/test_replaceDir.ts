import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import { replaceDir, restoreInterruptedSwap, restoreInterruptedSwaps, setAsideBeside, setAsidesIn } from "../../src/files/replaceDir.ts";
import { makeTempDir } from "../helpers/tempDir.js";

// Windows has no such permission on a folder, and root is not held by it.
const READ_ONLY = 0o555;
// The shape a swap gives a set-aside copy; tests use a fixed id to stand in for one an interrupted swap left.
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

  it("counts as set aside only a folder or a link at a name a swap gives, and only for its own folder", async () => {
    mkdirSync(path.join(place.parent, ".mulmoclaude-previous-out"));
    mkdirSync(path.join(place.parent, ".mulmoclaude-previous-out.not-an-id"));
    mkdirSync(path.join(place.parent, asideOf("outer")));
    writeFileSync(path.join(place.parent, asideOf("out").replace("0e0e0e0e", "1e1e1e1e")), "a file");
    assert.deepEqual(setAsideBeside(place.dir), []);
    mkdirSync(path.join(place.parent, asideOf("out")));
    assert.deepEqual(setAsideBeside(place.dir), [path.join(place.parent, asideOf("out"))]);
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

  it("neither moves nor removes a file at a set-aside name", async () => {
    const aside = path.join(place.parent, asideOf("out"));
    writeFileSync(aside, "unrelated");
    await replaceDir(place.dir, write("one"), unexpected);
    rmSync(place.dir, { recursive: true });
    await restoreInterruptedSwap(place.dir);
    await restoreInterruptedSwaps(place.parent, (name) => assert.fail(name));
    assert.deepEqual(await setAsidesIn(place.parent), []);
    assert.deepEqual(setAsideBeside(place.dir), []);
    assert.equal(readFileSync(aside, "utf-8"), "unrelated");
  });

  it("leaves nothing of its own behind when filling fails", async () => {
    await assert.rejects(replaceDir(place.dir, () => Promise.reject(new Error("no room")), unexpected));
    assert.deepEqual(readdirSync(place.parent), []);
  });

  const interruptSwap = (name = asideOf("out")): void => {
    mkdirSync(path.join(place.parent, name));
    writeFileSync(path.join(place.parent, name, "a.txt"), "only copy");
  };

  it("moves none of several copies set aside from a missing folder, and keeps them all", async () => {
    interruptSwap();
    interruptSwap(asideOf("out").replace("0e0e0e0e", "1e1e1e1e"));
    await assert.rejects(replaceDir(place.dir, write("one"), unexpected), /several copies/);
    assert.equal(readdirSync(place.parent).length, 2);
  });

  it("puts back the folder an interrupted swap left aside, and keeps it when the next run fails", async () => {
    interruptSwap();
    await assert.rejects(replaceDir(place.dir, () => Promise.reject(new Error("no room")), unexpected));
    assertOnly("only copy");
  });

  it("keeps a copy set aside by an earlier swap whose replacement did go in, and replaces the folder", async () => {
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

  it("changes nothing when the folder is a link into a copy set aside beside it", async () => {
    const copy = path.join(place.parent, asideOf("out"));
    mkdirSync(copy);
    writeFileSync(path.join(copy, "a.txt"), "only copy");
    symlinkSync(copy, place.dir, "junction");
    await assert.rejects(replaceDir(place.dir, write("new"), unexpected));
    assert.equal(readFileSync(path.join(place.dir, "a.txt"), "utf-8"), "only copy");
  });

  it("keeps a folder at the name an earlier version filled, even when the folder is a link into it", async () => {
    const copy = path.join(place.parent, ".mulmoclaude-replacing-out");
    mkdirSync(copy);
    writeFileSync(path.join(copy, "a.txt"), "only copy");
    symlinkSync(copy, place.dir, "junction");
    await replaceDir(place.dir, write("new"), unexpected);
    assert.equal(readFileSync(path.join(copy, "a.txt"), "utf-8"), "only copy");
  });

  it("lists only the set-aside folders that restoring would put back", async () => {
    mkdirSync(path.join(place.parent, asideOf("gone")));
    mkdirSync(path.join(place.parent, asideOf("here")));
    mkdirSync(path.join(place.parent, "here"));
    mkdirSync(path.join(place.parent, ".mulmoclaude-previous-other"));
    mkdirSync(path.join(place.parent, ".mulmoclaude-replacing-gone"));
    assert.deepEqual(await setAsidesIn(place.parent), [path.join(place.parent, asideOf("gone"))]);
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

  it("restoring puts back what is missing and removes nothing", async () => {
    interruptSwap();
    const present = path.join(place.parent, "notes");
    writeFileSync(present, "theirs");
    const beside = path.join(place.parent, asideOf("notes"));
    mkdirSync(beside);
    await restoreInterruptedSwaps(place.parent, (name) => assert.fail(name));
    assert.deepEqual(readdirSync(place.parent).sort(), [asideOf("notes"), "notes", "out"]);
    assert.equal(readFileSync(path.join(place.dir, "a.txt"), "utf-8"), "only copy");
  });

  it("restoring reports what cannot be put back and goes on with the rest", { skip: ignoresPermissions }, async () => {
    ["one", "two"].forEach((name) => mkdirSync(path.join(place.parent, asideOf(name))));
    chmodSync(place.parent, 0o555);
    const failed: string[] = [];
    await restoreInterruptedSwaps(place.parent, (name) => failed.push(name)).finally(() => chmodSync(place.parent, 0o755));
    assert.deepEqual(failed.sort(), ["one", "two"]);
  });
});
