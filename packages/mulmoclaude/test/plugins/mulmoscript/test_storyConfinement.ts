import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { configureWorkspaceBoundary } from "@mulmoclaude/core/files";
import { foundInStoriesOutside, storyRefusal } from "../../../server/plugins/storyConfinement.js";

const base = realpathSync(mkdtempSync(path.join(tmpdir(), "story-confine-")));
const workspace = path.join(base, "workspace");
const outside = path.join(base, "outside");
const stories = path.join(workspace, "artifacts", "stories");
const outDir = path.join(stories, "output", "deck");
const folders = (dir = outDir): string[] => [dir, path.join(dir, "images"), path.join(dir, "audio")];

before(() => {
  mkdirSync(stories, { recursive: true });
  mkdirSync(outside);
  writeFileSync(path.join(outside, "secret.png"), "x");
  writeFileSync(path.join(stories, "a.png"), "x");
  configureWorkspaceBoundary({ root: workspace, enforced: () => true });
});
after(() => {
  configureWorkspaceBoundary(null);
  rmSync(base, { recursive: true, force: true });
});

const fresh = (): void => rmSync(path.join(stories, "output"), { recursive: true, force: true });
const refusedFolders = (dir?: string): boolean => storyRefusal(workspace, { folders: folders(dir), references: [] }) !== null;

describe("storyRefusal — output folders", () => {
  it("allows folders that do not exist yet, and plain folders inside", () => {
    fresh();
    assert.equal(refusedFolders(), false);
    mkdirSync(path.join(outDir, "images"), { recursive: true });
    writeFileSync(path.join(outDir, "images", "1.png"), "x");
    assert.equal(refusedFolders(), false);
  });

  it("refuses an output folder that is a link out, and a folder not yet made below one", () => {
    fresh();
    mkdirSync(path.join(stories, "output"));
    symlinkSync(outside, outDir, "junction");
    assert.equal(refusedFolders(), true);
    rmSync(outDir);
    symlinkSync(outside, path.join(stories, "output", "elsewhere"), "junction");
    assert.equal(refusedFolders(path.join(stories, "output", "elsewhere", "deck")), true);
  });

  it("refuses an output folder that is a link to a place that does not exist", () => {
    fresh();
    mkdirSync(path.join(stories, "output"));
    symlinkSync(path.join(outside, "not-yet"), outDir, "junction");
    assert.equal(refusedFolders(), true);
  });

  it("allows an output folder that is a link to another folder inside", () => {
    fresh();
    const real = path.join(workspace, "renders");
    mkdirSync(real, { recursive: true });
    mkdirSync(path.join(stories, "output"));
    symlinkSync(real, outDir, "junction");
    assert.equal(refusedFolders(), false);
  });

  it("refuses a link anywhere below the output folder, wherever it leads", () => {
    [path.join(outside, "secret.png"), path.join(stories, "a.png")].forEach((target) => {
      fresh();
      mkdirSync(path.join(outDir, "images"), { recursive: true });
      symlinkSync(target, path.join(outDir, "images", "1.png"));
      assert.equal(refusedFolders(), true, target);
    });
  });

  it("refuses a folder outside the workspace, and everything when the workspace is gone", () => {
    fresh();
    assert.equal(refusedFolders(path.join(outside, "deck")), true);
    assert.notEqual(storyRefusal(path.join(base, "missing"), { folders: [], references: [] }), null);
  });
});

describe("storyRefusal — referenced files", () => {
  const refusal = (reference: string): string | null => storyRefusal(workspace, { folders: [], references: [reference] });

  it("allows a file inside, a link to one, and a file that does not exist", () => {
    fresh();
    symlinkSync(path.join(stories, "a.png"), path.join(stories, "inner-link.png"));
    [path.join(stories, "a.png"), path.join(stories, "inner-link.png"), path.join(stories, "none.png"), path.join(outside, "none.png")].forEach((reference) =>
      assert.equal(refusal(reference), null, reference),
    );
    rmSync(path.join(stories, "inner-link.png"));
  });

  it("refuses, naming it, a file outside or a link that leads out", () => {
    symlinkSync(path.join(outside, "secret.png"), path.join(stories, "out-link.png"));
    [path.join(outside, "secret.png"), path.join(stories, "out-link.png")].forEach((reference) => {
      const answer = refusal(reference);
      assert.ok(answer?.includes(reference), String(answer));
    });
    rmSync(path.join(stories, "out-link.png"));
  });
});

describe("foundInStoriesOutside", () => {
  it("refuses what was found in a stories folder that is a link out, and nothing else", () => {
    const linked = path.join(workspace, "linked-stories");
    symlinkSync(outside, linked, "junction");
    assert.equal(foundInStoriesOutside(workspace, linked, path.join(outside, "secret.png")), true);
    assert.equal(foundInStoriesOutside(workspace, stories, path.join(stories, "a.png")), false);
    assert.equal(foundInStoriesOutside(workspace, stories, path.join(outside, "secret.png")), false);
    assert.equal(foundInStoriesOutside(workspace, path.join(workspace, "missing"), path.join(outside, "secret.png")), false);
    rmSync(linked);
  });
});
