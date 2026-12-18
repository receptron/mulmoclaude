// Where a host path really leads, including a place that does not exist yet (#3884).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, realpathSync, symlinkSync } from "node:fs";
import path from "node:path";
import { nearestRealPath } from "../../server/utils/hostPathSpellings.js";
import { makeTempDir } from "../helpers/tempDir.js";

const posixOnly = { skip: process.platform === "win32" };
const makeRoot = (): string => realpathSync.native(makeTempDir("spellings-"));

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

  it("ends on links that only lead to each other", posixOnly, () => {
    const root = makeRoot();
    symlinkSync("pong", path.join(root, "ping"));
    symlinkSync("ping", path.join(root, "pong"));
    assert.equal(path.dirname(nearestRealPath(path.join(root, "ping"))), root);
  });
});
