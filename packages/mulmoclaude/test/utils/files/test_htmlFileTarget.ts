import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { renameSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { openHtmlFile } from "../../../server/utils/files/htmlFileTarget.js";

const PAGE = "<p>hi</p>";
const EXTENSION = /\.(html?|png)$/i;
const allowAll = (target: string): boolean => target === "";

describe("openHtmlFile", () => {
  let dir: string;
  const inDir = (name: string): string => path.join(dir, name);

  async function served(absPath: string, refusesTarget: (target: string) => boolean = allowAll): Promise<string | null> {
    const page = await openHtmlFile(absPath, { workspaceRoot: dir, extension: EXTENSION, refusesTarget });
    if (page === null) return null;
    try {
      assert.equal(page.target, inDir("page.html"));
      return await page.handle.readFile("utf8");
    } finally {
      await page.handle.close();
    }
  }

  before(async () => {
    dir = await realpath(await mkdtemp(path.join(tmpdir(), "mulmo-htmlfile-")));
    await writeFile(inDir("page.html"), PAGE);
    await writeFile(inDir("data.json"), "{}");
    await mkdir(inDir("folder.html"));
    await symlink(inDir("page.html"), inDir("alias.htm"));
    await symlink(inDir("data.json"), inDir("alias.png"));
  });

  after(() => rm(dir, { recursive: true, force: true }));

  it("serves a page, directly and through a link", async () => {
    assert.equal(await served(inDir("page.html")), PAGE);
    assert.equal(await served(inDir("alias.htm")), PAGE);
  });

  it("refuses a link whose target is not one of the served kinds", async () => {
    assert.equal(await served(inDir("alias.png")), null);
  });

  it("asks the host about the resolved file", async () => {
    assert.equal(await served(inDir("alias.htm"), (target) => target === inDir("page.html")), null);
  });

  it("does not follow a link put in the page's place after the check", async () => {
    const outside = await realpath(await mkdtemp(path.join(tmpdir(), "mulmo-htmlfile-out-")));
    const folder = inDir("swapped");
    await mkdir(folder);
    await writeFile(path.join(folder, "a.html"), PAGE);
    await writeFile(path.join(outside, "a.html"), "outside");
    // The host's rule runs between the check and the open, which is where a swap would land.
    const swap = (): boolean => {
      renameSync(folder, inDir("moved"));
      symlinkSync(outside, folder, "dir");
      return false;
    };
    try {
      assert.equal(await served(path.join(folder, "a.html"), swap), null);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("refuses a directory and a missing file", async () => {
    assert.equal(await served(inDir("folder.html")), null);
    assert.equal(await served(inDir("gone.html")), null);
  });
});
