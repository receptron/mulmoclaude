import { after, afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { configureWorkspaceBoundary } from "@mulmoclaude/core/files";
import { canMergeTopics, canWriteDay } from "../../server/utils/files/journal-io.js";
import { ARCHIVE_DIR, DAILY_DIR, summariesRoot, TOPICS_DIR } from "../../server/workspace/journal/paths.js";

const roots: string[] = [];
const makeRoot = (prefix: string): string => {
  const dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), prefix)));
  roots.push(dir);
  return dir;
};
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const DAY = "2026-04-01";

describe("journal checks when the summaries folder leads outside but its folders lead back in", () => {
  const setup = { root: "" };

  beforeEach(() => {
    setup.root = makeRoot("journal-preflight-");
    const outside = makeRoot("journal-preflight-outside-");
    const summaries = summariesRoot(setup.root);
    mkdirSync(path.dirname(summaries), { recursive: true });
    symlinkSync(outside, summaries, "junction");
    [DAILY_DIR, TOPICS_DIR, ARCHIVE_DIR].forEach((name) => {
      const inside = path.join(setup.root, `kept-${name}`);
      mkdirSync(inside);
      symlinkSync(inside, path.join(outside, name), "junction");
    });
    configureWorkspaceBoundary({ root: setup.root, enforced: () => true });
  });
  afterEach(() => configureWorkspaceBoundary(null));

  it("does not let a day be written that could not be recorded as done", () => {
    assert.equal(canWriteDay(DAY, setup.root), false);
  });

  it("does not let topics be merged when the merge could not be recorded", () => {
    assert.equal(canMergeTopics(setup.root), false);
  });
});

describe("journal checks when every folder is inside", () => {
  it("lets a day be written and topics be merged", () => {
    const root = makeRoot("journal-preflight-plain-");
    configureWorkspaceBoundary({ root, enforced: () => true });
    try {
      assert.equal(canWriteDay(DAY, root), true);
      assert.equal(canMergeTopics(root), true);
    } finally {
      configureWorkspaceBoundary(null);
    }
  });
});
