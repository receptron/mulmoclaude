// Every tool that takes a path to an existing file is bound to the host's rule about private files.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import { SAMPLE_SCRIPT } from "kenteiscript/plugin";
import { HTML_FILE_MOUNT, htmlFileUrl } from "@mulmoclaude/html-plugin";
import { isolateHome } from "../helpers/isolatedHome.js";

const KEY = "TYPESAFE_API_KEY";

describe("path tools and the host's private files", () => {
  const savedKey = process.env[KEY];
  let home = "";
  let restoreHome: () => void = () => {};
  let accepts: Record<string, (file: string) => Promise<boolean>> = {};

  let server: http.Server;

  // Through a link, because the URL itself may not name a hidden folder.
  const servesPage = async (file: string): Promise<boolean> => {
    const link = path.join(await mkdtemp(path.join(home, "link-")), "page.html");
    await symlink(file, link);
    const address = server.address();
    assert.ok(address !== null && typeof address === "object");
    const response = await fetch(`http://127.0.0.1:${address.port}${htmlFileUrl(link)}`);
    return response.ok;
  };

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
    const { readResolvedText } = await import("../../server/utils/files/by-path.js");
    const { htmlFileMount } = await import("../../server/utils/files/htmlFileMount.js");
    const { workspacePath } = await import("../../server/workspace/workspace.js");
    await mkdir(workspacePath, { recursive: true });
    const app = express();
    app.use(
      HTML_FILE_MOUNT,
      htmlFileMount(/\.html$/, () => "default-src 'none'"),
    );
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    accepts = {
      "doc.json": async (file) => mulmoScriptOps.resolveStory(file, defaultRoot.root).ok,
      "quiz.json": async (file) => /valid KenteiScript/.test(JSON.stringify(await executeKenteiScript({}, { action: "checkScript", path: file }))),
      "model.shape": async (file) => shapeFiles.byPath.exists(file),
      "page.html": servesPage,
    };
    await Promise.all([mkdir(path.join(home, "plain")), mkdir(path.join(home, ".claude"))]);
    const files = Object.keys(accepts).flatMap((name) => [plain(name), priv(name)]);
    await Promise.all(files.map((file) => writeFile(file, JSON.stringify(SAMPLE_SCRIPT))));
    assert.equal(await readResolvedText(plain("doc.json")), JSON.stringify(SAMPLE_SCRIPT));
    assert.equal(await readResolvedText(plain("gone.json")), null);
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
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
