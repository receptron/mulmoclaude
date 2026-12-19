import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { replaceDir } from "../../src/files/replaceDir.ts";
import { makeTempDir } from "../helpers/tempDir.js";

describe("replaceDir", () => {
  const place = { parent: "", dir: "" };
  const write = (text: string) => async (staging: string) => {
    await writeFile(path.join(staging, "a.txt"), text);
    return text;
  };
  const unexpected = (err: unknown): void => assert.fail(String(err));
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

  it("succeeds when only the replaced folder cannot be removed", { skip: process.platform === "win32" }, async () => {
    await replaceDir(place.dir, write("one"), unexpected);
    chmodSync(place.dir, 0o555);
    const leftovers: unknown[] = [];
    assert.equal(await replaceDir(place.dir, write("two"), (err) => leftovers.push(err)), "two");
    assert.equal(leftovers.length, 1);
    assert.equal(readFileSync(path.join(place.dir, "a.txt"), "utf-8"), "two");
    chmodSync(path.join(place.parent, ".previous-out"), 0o755);
    await replaceDir(place.dir, write("three"), unexpected);
    assertOnly("three");
  });

  it("clears what a dead process left beside the folder", async () => {
    mkdirSync(path.join(place.parent, ".replacing-out"));
    writeFileSync(path.join(place.parent, ".replacing-out", "half.txt"), "half");
    assert.equal(await replaceDir(place.dir, write("one"), unexpected), "one");
    assertOnly("one");
  });
});
