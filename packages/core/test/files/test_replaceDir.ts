import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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
    assert.equal(await replaceDir(place.dir, write("one")), "one");
    writeFileSync(path.join(place.dir, "stale.txt"), "stale");
    await replaceDir(place.dir, write("two"));
    assertOnly("two");
  });

  const failures: [string, (staging: string) => Promise<void>][] = [
    ["filling fails", () => Promise.reject(new Error("no room"))],
    ["the filled folder cannot be moved in", (staging) => rm(staging, { recursive: true })],
  ];
  failures.forEach(([name, fail]) => {
    it(`keeps the previous folder when ${name}`, async () => {
      await replaceDir(place.dir, write("one"));
      await assert.rejects(replaceDir(place.dir, fail));
      assertOnly("one");
    });
  });

  it("runs calls for one folder one after another", async () => {
    const texts = ["one", "two", "three"];
    assert.deepEqual(await Promise.all(texts.map((text) => replaceDir(place.dir, write(text)))), texts);
    assertOnly("three");
  });

  it("clears what a dead process left beside the folder", async () => {
    mkdirSync(path.join(place.parent, ".replacing-out"));
    writeFileSync(path.join(place.parent, ".replacing-out", "half.txt"), "half");
    assert.equal(await replaceDir(place.dir, write("one")), "one");
    assertOnly("one");
  });
});
