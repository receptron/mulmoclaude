import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { htmlFileTarget } from "../../../server/utils/files/htmlFileTarget.js";

const EXTENSION = /\.(html?|png)$/i;
const allowAll = { extension: EXTENSION, refusesTarget: () => false };

describe("htmlFileTarget", () => {
  let dir: string;
  const inDir = (name: string): string => path.join(dir, name);

  before(async () => {
    dir = await realpath(await mkdtemp(path.join(tmpdir(), "mulmo-htmlfile-")));
    await writeFile(inDir("page.html"), "<p>hi</p>");
    await writeFile(inDir("data.json"), "{}");
    await mkdir(inDir("folder.html"));
    await symlink(inDir("page.html"), inDir("alias.htm"));
    await symlink(inDir("data.json"), inDir("alias.png"));
  });

  after(() => rm(dir, { recursive: true, force: true }));

  it("serves a page, directly and through a link", async () => {
    assert.equal(await htmlFileTarget(inDir("page.html"), allowAll), inDir("page.html"));
    assert.equal(await htmlFileTarget(inDir("alias.htm"), allowAll), inDir("page.html"));
  });

  it("refuses a link whose target is not one of the served kinds", async () => {
    assert.equal(await htmlFileTarget(inDir("alias.png"), allowAll), null);
  });

  it("asks the host about the resolved file", async () => {
    const refusing = { extension: EXTENSION, refusesTarget: (target: string) => target === inDir("page.html") };
    assert.equal(await htmlFileTarget(inDir("alias.htm"), refusing), null);
  });

  it("refuses a directory and a missing file", async () => {
    assert.equal(await htmlFileTarget(inDir("folder.html"), allowAll), null);
    assert.equal(await htmlFileTarget(inDir("gone.html"), allowAll), null);
  });
});
