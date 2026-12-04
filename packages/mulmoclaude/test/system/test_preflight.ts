import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import type { AddressInfo } from "node:net";
import { buildPreflight } from "../../server/system/preflight.js";
import { createPreflightRouter } from "../../server/api/routes/preflight.js";
import { isPreflightCheck, worstPreflightLevel } from "../../src/config/preflight.js";

const allGood = { workspaceWritable: true, mcpSkipped: [], geminiAvailable: true };

describe("buildPreflight", () => {
  it("reports every check ok when everything is set up", () => {
    assert.deepEqual(
      buildPreflight(allGood).map((check) => [check.id, check.level]),
      [
        ["workspace", "ok"],
        ["mcp", "ok"],
        ["gemini", "ok"],
      ],
    );
  });

  it("an unwritable workspace is an error, a missing Gemini key only a warning", () => {
    const checks = buildPreflight({ ...allGood, workspaceWritable: false, geminiAvailable: false });
    assert.equal(checks.find((check) => check.id === "workspace")?.level, "error");
    assert.equal(checks.find((check) => check.id === "gemini")?.level, "warn");
  });

  it("names the MCP servers left out, sorted, and reports an unreadable mcp.json as an error", () => {
    assert.deepEqual(
      buildPreflight({ ...allGood, mcpSkipped: ["notion", "github"] }).find((check) => check.id === "mcp"),
      {
        id: "mcp",
        level: "warn",
        items: ["github", "notion"],
      },
    );
    assert.deepEqual(
      buildPreflight({ ...allGood, mcpSkipped: null }).find((check) => check.id === "mcp"),
      { id: "mcp", level: "error", items: [] },
    );
  });
});

describe("preflight wire", () => {
  it("accepts a well-formed check and refuses the rest", () => {
    assert.equal(isPreflightCheck({ id: "mcp", level: "warn", items: ["a"] }), true);
    for (const bad of [
      null,
      {},
      { id: "x", level: "ok", items: [] },
      { id: "mcp", level: "bad", items: [] },
      { id: "mcp", level: "ok", items: [1] },
      { id: "mcp", level: "ok" },
    ])
      assert.equal(isPreflightCheck(bad), false, JSON.stringify(bad));
  });

  it("the worst level wins, ok when there are none", () => {
    assert.equal(worstPreflightLevel([]), "ok");
    assert.equal(worstPreflightLevel(buildPreflight({ ...allGood, geminiAvailable: false })), "warn");
    assert.equal(worstPreflightLevel(buildPreflight({ ...allGood, geminiAvailable: false, workspaceWritable: false })), "error");
  });
});

describe("GET /api/preflight", () => {
  async function get(deps: Parameters<typeof createPreflightRouter>[0]): Promise<unknown> {
    const app = express();
    app.disable("x-powered-by");
    app.use(createPreflightRouter(deps));
    const server = app.listen(0);
    try {
      const { port } = server.address() as AddressInfo;
      const res = await fetch(`http://127.0.0.1:${port}/api/preflight`);
      return await res.json();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  it("checks the real folder, and turns a throwing mcp.json read into an error", async (context) => {
    const dir = mkdtempSync(path.join(tmpdir(), "preflight-"));
    context.after(() => rmSync(dir, { recursive: true, force: true }));
    const ok = await get({ workspacePath: dir, skippedMcpServers: () => [], geminiAvailable: () => true });
    assert.deepEqual(ok, buildPreflight(allGood) && { checks: buildPreflight(allGood) });
    const broken = await get({
      workspacePath: path.join(dir, "missing"),
      skippedMcpServers: () => {
        throw new Error("unreadable");
      },
      geminiAvailable: () => false,
    });
    assert.deepEqual(broken, { checks: buildPreflight({ workspaceWritable: false, mcpSkipped: null, geminiAvailable: false }) });
  });
});

describe("mcpConfigProblem", () => {
  it("is null for a missing file and a usable one", async () => {
    const { mcpConfigProblem } = await import("../../server/system/config.js");
    assert.equal(mcpConfigProblem(null), null);
    assert.equal(mcpConfigProblem(JSON.stringify({ mcpServers: {} })), null);
  });

  it("names broken JSON and a wrong shape, which loadMcpConfig would treat as no servers", async () => {
    const { mcpConfigProblem } = await import("../../server/system/config.js");
    assert.match(mcpConfigProblem("{ not json") ?? "", /not valid JSON/);
    assert.match(mcpConfigProblem(JSON.stringify({ mcpServers: [] })) ?? "", /expected shape/);
    assert.match(mcpConfigProblem("[]") ?? "", /expected shape/);
  });
});
