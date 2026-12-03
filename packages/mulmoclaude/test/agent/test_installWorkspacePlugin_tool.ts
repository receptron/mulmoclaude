import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { resolvesInside, type InstallResult } from "@mulmoclaude/core/runtime-plugins";
import { makeInstallWorkspacePluginTool } from "../../server/agent/mcp-tools/installWorkspacePlugin.js";
import { isMcpToolAllowedWhereAgentsRun, mcpTools } from "../../server/agent/mcp-tools/index.js";
import { getActiveToolDescriptors } from "../../server/agent/activeTools.js";
import { ROLES } from "../../src/config/roles.js";
import { TOOL_NAMES } from "../../src/config/toolNames.js";

const HOST = path.resolve("/ws/mulmoclaude");
const ENTRY = { name: "@me/card", version: "0.1.0", tgz: "me-card-0.1.0-abc.tgz", installedAt: "2026-12-03T00:00:00.000Z", source: "file:/x.tgz" };

function toolWith(result: InstallResult, inside = true) {
  const sources: string[] = [];
  const tool = makeInstallWorkspacePluginTool({
    workspace: HOST,
    install: (source) => (sources.push(source), Promise.resolve(result)),
    resolvesInside: () => inside,
  });
  return { tool, sources };
}

describe("installWorkspacePlugin", () => {
  it("is offered to every role when agents run on this machine, and to none in the sandbox", () => {
    const offered = (onHost: boolean) =>
      ROLES.filter((role) => getActiveToolDescriptors(role, onHost).some((descriptor) => descriptor.name === TOOL_NAMES.installWorkspacePlugin)).length;
    assert.equal(offered(true), ROLES.length);
    assert.equal(offered(false), 0);
  });

  it("is refused where agents run in the sandbox, even when called directly", () => {
    const registered = mcpTools.find((tool) => tool.definition.name === TOOL_NAMES.installWorkspacePlugin);
    assert.ok(registered);
    assert.equal(isMcpToolAllowedWhereAgentsRun(registered, false), false);
    assert.equal(isMcpToolAllowedWhereAgentsRun(registered, true), true);
    assert.equal(isMcpToolAllowedWhereAgentsRun({}, false), true, "a tool that runs no host code stays allowed");
  });

  it("installs the absolute file a workspace path names, and says when the tool is offered", async () => {
    const { tool, sources } = toolWith({ status: "installed", entry: ENTRY, replaced: null });
    const reply = await tool.handler({ path: "plugins/src/card/card-0.1.0.tgz" });
    assert.deepEqual(sources, [`file:${path.join(HOST, "plugins", "src", "card", "card-0.1.0.tgz")}`]);
    assert.match(reply, /^Installed @me\/card@0\.1\.0 as plugins\/me-card-0\.1\.0-abc\.tgz\.$/m);
    assert.match(reply, /next message/);
  });

  it("names the version it replaced", async () => {
    const { tool } = toolWith({ status: "installed", entry: ENTRY, replaced: { ...ENTRY, tgz: "me-card-0.1.0-old.tgz" } });
    assert.match(await tool.handler({ path: "plugins/src/card/card-0.1.0.tgz" }), /replaced 0\.1\.0, me-card-0\.1\.0-old\.tgz/);
  });

  it("says when the same contents were installed again", async () => {
    const { tool } = toolWith({ status: "installed", entry: ENTRY, replaced: ENTRY });
    assert.match(await tool.handler({ path: "plugins/src/card/card-0.1.0.tgz" }), /already installed; nothing changed/);
  });

  it("passes core's refusal on", async () => {
    const { tool } = toolWith({ status: "failed", error: "Another plugin is being installed" });
    assert.match(await tool.handler({ path: "plugins/src/card/card-0.1.0.tgz" }), /not installed: Another plugin is being installed/);
  });

  it("installs nothing for a path outside the workspace, or one that leads out", async () => {
    const outside = toolWith({ status: "installed", entry: ENTRY, replaced: null });
    assert.match(await outside.tool.handler({ path: "../card.tgz" }), /inside the workspace/);
    assert.match(await outside.tool.handler({}), /`path` is required/);
    assert.deepEqual(outside.sources, []);

    const linked = toolWith({ status: "installed", entry: ENTRY, replaced: null }, false);
    assert.match(await linked.tool.handler({ path: "plugins/src/card/card-0.1.0.tgz" }), /no such file inside the workspace/);
    assert.deepEqual(linked.sources, []);
  });
});

describe("installWorkspacePlugin — on disk", { skip: process.platform === "win32" ? "creating a symlink needs privileges on Windows" : false }, () => {
  function workspace(context: TestContext): string {
    const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "install-workspace-plugin-")));
    context.after(() => rmSync(dir, { recursive: true, force: true }));
    return dir;
  }

  it("installs a file inside, and refuses a link inside that leads out or a missing file", async (context) => {
    const root = workspace(context);
    const host = path.join(root, "ws");
    mkdirSync(path.join(host, "plugins", "src"), { recursive: true });
    writeFileSync(path.join(host, "plugins", "src", "card.tgz"), "");
    writeFileSync(path.join(root, "secret.tgz"), "");
    symlinkSync(path.join(root, "secret.tgz"), path.join(host, "plugins", "src", "link.tgz"));
    const sources: string[] = [];
    const tool = makeInstallWorkspacePluginTool({
      workspace: host,
      install: (source) => (sources.push(source), Promise.resolve({ status: "installed", entry: ENTRY, replaced: null })),
      resolvesInside,
    });
    assert.match(await tool.handler({ path: "plugins/src/link.tgz" }), /no such file inside the workspace/);
    assert.match(await tool.handler({ path: "plugins/src/missing.tgz" }), /no such file inside the workspace/);
    assert.match(await tool.handler({ path: "plugins/src/card.tgz" }), /^Installed /);
    assert.deepEqual(sources, [`file:${path.join(host, "plugins", "src", "card.tgz")}`]);
  });
});
