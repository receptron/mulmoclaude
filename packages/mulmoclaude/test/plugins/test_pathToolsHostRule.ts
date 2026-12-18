// Every tool that takes a path to an existing file is bound to the host's rule about private files.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { SAMPLE_SCRIPT } from "kenteiscript/plugin";
import { isolateHome } from "../helpers/isolatedHome.js";

const KEY = "TYPESAFE_API_KEY";

describe("path tools and the host's private files", () => {
  const savedKey = process.env[KEY];
  let home = "";
  let restoreHome: () => void = () => {};
  let accepts: Record<string, (file: string) => Promise<boolean>> = {};

  const plain = (name: string): string => path.join(home, "plain", name);
  const priv = (name: string): string => path.join(home, ".claude", name);

  before(async () => {
    home = await realpath(await mkdtemp(path.join(tmpdir(), "mulmo-path-tools-")));
    restoreHome = isolateHome(home);
    process.env[KEY] = "dummy";
    const { parseSuppliedRoot } = await import("../../server/api/routes/mulmoScriptWriteRoot.js");
    const defaultRoot = parseSuppliedRoot(undefined);
    assert.ok(defaultRoot.ok);
    const { mulmoScriptOps } = await import("../../server/plugins/mulmoscript-server.js");
    const { executeKenteiScript } = await import("../../server/plugins/kentei-builtin.js");
    const { shapeFiles } = await import("../../server/agent/mcp-tools/exportShapeScriptUsdz.js");
    const { readResolvedText, refusesTarget } = await import("../../server/utils/files/by-path.js");
    const { openHtmlFile } = await import("../../server/utils/files/htmlFileTarget.js");
    accepts = {
      "doc.json": async (file) => mulmoScriptOps.resolveStory(file, defaultRoot.root).ok,
      "quiz.json": async (file) => /valid KenteiScript/.test(JSON.stringify(await executeKenteiScript({}, { action: "checkScript", path: file }))),
      "model.shape": async (file) => shapeFiles.byPath.exists(file),
      "page.html": async (file) => {
        const page = await openHtmlFile(file, { workspaceRoot: home, extension: /\.html$/, refusesTarget });
        await page?.handle.close();
        return page !== null;
      },
    };
    await Promise.all([mkdir(path.join(home, "plain")), mkdir(path.join(home, ".claude"))]);
    const files = Object.keys(accepts).flatMap((name) => [plain(name), priv(name)]);
    await Promise.all(files.map((file) => writeFile(file, JSON.stringify(SAMPLE_SCRIPT))));
    assert.equal(await readResolvedText(plain("doc.json")), JSON.stringify(SAMPLE_SCRIPT));
    assert.equal(await readResolvedText(plain("gone.json")), null);
  });

  after(async () => {
    if (savedKey === undefined) delete process.env.TYPESAFE_API_KEY;
    else process.env[KEY] = savedKey;
    restoreHome();
    await rm(home, { recursive: true, force: true });
  });

  ["doc.json", "quiz.json", "model.shape", "page.html"].forEach((name) => {
    it(`opens ${name} from an ordinary folder and refuses it from the Claude config`, async () => {
      const accept = accepts[name] ?? assert.fail(`no tool for ${name}`);
      assert.equal(await accept(plain(name)), true);
      assert.equal(await accept(priv(name)), false);
    });
  });
});
