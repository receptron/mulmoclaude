// Where a host path really leads, including a place that does not exist yet (#3884).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { nearestRealPath } from "../../server/utils/hostPathSpellings.js";
import { makeTempDir } from "../helpers/tempDir.js";

const posixOnly = { skip: process.platform === "win32" };
const makeRoot = (): string => realpathSync.native(makeTempDir("spellings-"));

const SEED = 3884;
const TREES = 200;
const MIN_CHECKED = 100;
const FOLDERS_PER_TREE = 4;
const LINKS_PER_TREE = 6;
const NAMES = ["a", "b", "c"];

type Random = (limit: number) => number;

function randomFrom(seed: number): Random {
  const state = { value: seed };
  return (limit) => {
    state.value = (state.value * 1103515245 + 12345) % 2147483648;
    return Math.floor((state.value / 2147483648) * limit);
  };
}

const randomName = (random: Random): string => NAMES[random(NAMES.length)] ?? "a";
const randomFolder = (random: Random): string => Array.from({ length: 1 + random(3) }, () => randomName(random)).join("/");

// A link names a folder, or goes through an earlier link and often back out of it with `..`.
// Only earlier links, so each one climbs at most one folder further than the last.
function randomTarget(random: Random, index: number): string {
  if (index === 0 || random(3) === 0) return randomFolder(random);
  const earlier = `link${random(index)}`;
  return random(3) === 0 ? `${earlier}/${randomName(random)}` : `${earlier}/../${randomName(random)}`;
}

/** Where the system creates a file asked for by this name, or null when it cannot. */
function createdThrough(asked: string): string | null {
  try {
    writeFileSync(asked, "", { flag: "a" });
    return realpathSync.native(asked);
  } catch {
    return null;
  }
}

/** How many dangling links the system could create a file through, each at the predicted place. */
function predictionsHeld(random: Random): number {
  const tree = path.join(makeRoot(), ...Array.from({ length: LINKS_PER_TREE }, () => "up"));
  Array.from({ length: FOLDERS_PER_TREE }).forEach(() => mkdirSync(path.join(tree, randomFolder(random)), { recursive: true }));
  const links = Array.from({ length: LINKS_PER_TREE }, (_unused, index) => path.join(tree, `link${index}`));
  links.forEach((link, index) => symlinkSync(randomTarget(random, index), link));
  return links.filter((link) => {
    if (existsSync(link)) return false;
    const predicted = nearestRealPath(link);
    const created = createdThrough(link);
    if (created !== null) assert.equal(predicted, created, `seed ${SEED}, ${link}`);
    return created !== null;
  }).length;
}

describe("nearestRealPath", () => {
  it("keeps a missing path, resolving only what exists", () => {
    const root = makeRoot();
    assert.equal(nearestRealPath(path.join(root, "a", "b")), path.join(root, "a", "b"));
  });

  it("follows a chain of links to a file that does not exist", posixOnly, () => {
    const root = makeRoot();
    symlinkSync("second", path.join(root, "first"));
    symlinkSync(path.join(root, "gone", "file"), path.join(root, "second"));
    assert.equal(nearestRealPath(path.join(root, "first")), path.join(root, "gone", "file"));
  });

  it("follows a missing directory link below the path it was asked about", posixOnly, () => {
    const root = makeRoot();
    symlinkSync(path.join(root, "gone"), path.join(root, "dir"));
    assert.equal(nearestRealPath(path.join(root, "dir", "x", "y")), path.join(root, "gone", "x", "y"));
  });

  it("starts a relative link at the folder it is really in", posixOnly, () => {
    const root = makeRoot();
    mkdirSync(path.join(root, "real", "inner"), { recursive: true });
    symlinkSync(path.join(root, "real", "inner"), path.join(root, "alias"));
    symlinkSync(path.join("..", "gone"), path.join(root, "real", "inner", "link"));
    assert.equal(nearestRealPath(path.join(root, "alias", "link")), path.join(root, "real", "gone"));
  });

  it("ends on links that only lead to each other, however often they branch", posixOnly, () => {
    const root = makeRoot();
    symlinkSync("pong/pong/pong", path.join(root, "ping"));
    symlinkSync("ping/ping/ping", path.join(root, "pong"));
    assert.ok(nearestRealPath(path.join(root, "ping")).startsWith(root));
  });

  // The system is the judge: a file created through the link must land on the predicted place.
  it("names the place the filesystem then uses, over generated trees of links", posixOnly, () => {
    const checked = Array.from({ length: TREES }, (_unused, tree) => predictionsHeld(randomFrom(SEED + tree))).reduce((sum, count) => sum + count, 0);
    assert.ok(checked >= MIN_CHECKED, `too few missing paths were checked (${checked}), so the generator no longer exercises this`);
  });
});
