// Its own file: the setting is read once, when the server modules are imported.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isolateHome } from "../../helpers/isolatedHome.js";

describe("makeByPathFileOps when the Claude config cannot be examined", () => {
  let home: string;
  let restoreHome: () => void = () => {};
  let files: ReturnType<(typeof import("../../../server/utils/files/by-path.js"))["makeByPathFileOps"]>;

  before(async () => {
    home = await mkdtemp(path.join(tmpdir(), "mulmo-by-path-env-"));
    restoreHome = isolateHome(home);
    process.env.CLAUDE_CONFIG_DIR = path.join(home, "plain.md"); // a file where a folder belongs
    const { makeByPathFileOps } = await import("../../../server/utils/files/by-path.js");
    files = makeByPathFileOps([".md"]);
    await mkdir(path.join(home, ".claude"));
    await writeFile(path.join(home, ".claude", "CLAUDE.md"), "host");
    await writeFile(path.join(home, "plain.md"), "plain");
  });

  after(async () => {
    restoreHome();
    await rm(home, { recursive: true, force: true });
  });

  it("refuses, without throwing from a yes-or-no question", async () => {
    const plain = path.join(home, "plain.md");
    assert.equal(await files.exists(plain), false);
    await assert.rejects(files.read(plain), /no file exists/);
  });
});
