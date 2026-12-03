import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { workspacePackageFile } from "../../server/plugins/workspacePackageFile.js";

const HOST = path.resolve("/ws/mulmoclaude");
const roots = { host: HOST, container: "/home/node/mulmoclaude" };
const inHost = (...parts: string[]): string => path.join(HOST, ...parts);

describe("workspacePackageFile", () => {
  it("maps a workspace-relative, a sandbox and a host path to the same host file", () => {
    const expected = { ok: true, absolute: inHost("plugins", "src", "card", "card-0.1.0.tgz") };
    assert.deepEqual(workspacePackageFile("plugins/src/card/card-0.1.0.tgz", roots), expected);
    assert.deepEqual(workspacePackageFile("/home/node/mulmoclaude/plugins/src/card/card-0.1.0.tgz", roots), expected);
    assert.deepEqual(workspacePackageFile(inHost("plugins", "src", "card", "card-0.1.0.tgz"), roots), expected);
    assert.deepEqual(workspacePackageFile("  ./plugins/src/card/card-0.1.0.tgz \n", roots), expected);
  });

  it("accepts a folder whose name only starts with two dots", () => {
    assert.deepEqual(workspacePackageFile("..card/card-0.1.0.tgz", roots), { ok: true, absolute: inHost("..card", "card-0.1.0.tgz") });
  });

  it("refuses what names no package file", () => {
    for (const input of [undefined, null, 3, {}, "", "   ", "plugins/src/card", "card.tar.gz", "card.tgz.txt", "/home/node/mulmoclaude"]) {
      const named = workspacePackageFile(input, roots);
      assert.equal(named.ok, false, String(input));
    }
    assert.equal(workspacePackageFile("card\0.tgz", roots).ok, false);
  });

  it("refuses a file outside the workspace, in either coordinate system", () => {
    const outside = [
      "../card.tgz",
      "plugins/../../card.tgz",
      "/home/node/mulmoclaude/../card.tgz",
      "/home/node/mulmoclaudeX/card.tgz",
      "/etc/card.tgz",
      path.join(path.dirname(HOST), "card.tgz"),
      path.join(`${HOST}X`, "card.tgz"),
    ];
    for (const input of outside) {
      const named = workspacePackageFile(input, roots);
      assert.equal(named.ok, false, input);
      if (!named.ok) assert.match(named.error, /inside the workspace/, input);
    }
  });
});
