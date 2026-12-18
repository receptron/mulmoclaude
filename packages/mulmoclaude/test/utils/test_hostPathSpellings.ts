// Where a host path really leads, including a place that does not exist yet (#3884).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, realpathSync, symlinkSync } from "node:fs";
import path from "node:path";
import { nearestRealPath } from "../../server/utils/hostPathSpellings.js";
import { makeTempDir } from "../helpers/tempDir.js";

const posixOnly = { skip: process.platform === "win32" };
const makeRoot = (): string => realpathSync.native(makeTempDir("spellings-"));

const SEED = 3884;
const TREES = 150;
const MIN_CHECKED = 50;
const ENTRIES_PER_TREE = 10;
const NAMES = ["a", "b", "c", "d"];
const LINK_PARTS = [...NAMES, ".."];

type Random = (limit: number) => number;

function randomFrom(seed: number): Random {
  const state = { value: seed };
  return (limit) => {
    state.value = (state.value * 1103515245 + 12345) % 2147483648;
    return Math.floor((state.value / 2147483648) * limit);
  };
}

const randomPath = (random: Random, parts: readonly string[]): string =>
  Array.from({ length: 1 + random(3) }, () => parts[random(parts.length)] ?? "a").join("/");

function addEntry(root: string, random: Random): void {
  const entry = path.join(root, randomPath(random, NAMES));
  try {
    if (random(2) === 0) mkdirSync(entry, { recursive: true });
    else symlinkSync(randomPath(random, LINK_PARTS), entry);
  } catch {
    // The name is taken or its folder is missing: the tree just has one entry fewer.
  }
}

// Nothing can be created where links lead in a circle.
function createdAt(dir: string): boolean {
  try {
    mkdirSync(dir, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

/** How many missing paths led to the predicted place once it was created. */
function predictionsHeld(root: string, random: Random): number {
  Array.from({ length: ENTRIES_PER_TREE }).forEach(() => addEntry(root, random));
  return NAMES.map((name) => path.join(root, name)).filter((asked) => {
    const predicted = nearestRealPath(asked);
    if (existsSync(asked) || !predicted.startsWith(root + path.sep)) return false;
    if (!createdAt(predicted) || !existsSync(asked)) return false; // also a link through a folder that is still missing
    assert.equal(realpathSync.native(asked), predicted, `seed ${SEED}, ${asked}`);
    return true;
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

  // The filesystem is the judge: once something is created at the predicted place, the path must lead there.
  it("names the place the filesystem then uses, over generated trees of links", posixOnly, () => {
    const checked = Array.from({ length: TREES }, (_unused, tree) => predictionsHeld(makeRoot(), randomFrom(SEED + tree))).reduce(
      (sum, count) => sum + count,
      0,
    );
    assert.ok(checked >= MIN_CHECKED, `too few missing paths were checked (${checked}), so the generator no longer exercises this`);
  });
});
