// The sandbox token (#3855): what it reaches, who it resolves to, and that the
// Docker sandbox is handed it instead of the owner token.

import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import express from "express";
import { isSandboxApiRequest, SANDBOX_FIXED_ROUTES, sandboxToolRoutes } from "../../server/api/auth/sandboxTokenAccess.js";
import { resolvePrincipal } from "../../server/api/auth/clientTokenRule.js";
import { bearerAuth } from "../../server/api/auth/bearerAuth.js";
import { isSocketAuthorizedBearer } from "../../server/api/auth/principal.js";
import {
  __resetForTests,
  deleteSandboxTokenFile,
  generateAndWriteSandboxToken,
  generateAndWriteToken,
  getSandboxToken,
  requireSandboxTokenFile,
  sandboxTokenFilePath,
} from "../../server/api/auth/token.js";
import { buildMulmoclaudeServer, dockerBindMountArgs } from "../../server/agent/config.js";
import { CONTAINER_WORKSPACE_PATH } from "../../server/agent/containerPaths.js";
import { makeTempDir } from "../helpers/tempDir.js";
import { sandboxClaudeConfigMounts } from "../../server/agent/sandboxClaudeConfigPlan.js";

// The sandbox's Claude config mounts as the spawn path builds them (#3865).
const CLAUDE_CONFIG_MOUNTS = sandboxClaudeConfigMounts({
  hostConfigDir: "/home/user/.claude",
  sandboxConfigDir: "/home/user/.mulmoclaude/sandbox-claude",
  hostEntries: [{ name: "settings.json", kind: "file" }],
  claudeJsonCopy: "/tmp/mulmoclaude-sandbox-claude-json/spawn/.claude.json",
});

const runFile = promisify(execFile);
const WROTE_THEN_EXITED = 42;

const ROUTES = [...SANDBOX_FIXED_ROUTES, ...sandboxToolRoutes(["/api/chart", "/api/brep"])];
const allowed = (method: string, apiPath: string): boolean => isSandboxApiRequest({ method, path: apiPath }, ROUTES);

describe("isSandboxApiRequest — what in-container code calls", () => {
  const reachable: [string, string][] = [
    ["POST", "/internal/tool-result"],
    ["POST", "/mcp/broker-ready"],
    ["POST", "/mcp/broker-starting"],
    ["POST", "/mcp-tools/readXPost"],
    ["POST", "/plugins/runtime/%40scope%2Fname/dispatch"],
    ["GET", "/skills"],
    ["POST", "/skills"],
    ["GET", "/skills/my-skill"],
    ["PUT", "/skills/my-skill"],
    ["DELETE", "/skills/my-skill"],
    ["POST", "/hooks/log"],
    ["POST", "/wiki/internal/snapshot"],
    ["POST", "/config/refresh"],
    ["GET", "/diagnostics/report"],
    ["HEAD", "/diagnostics/report"],
    ["GET", "/health"],
    ["GET", "/sandbox"],
    ["PUT", "/config/scheduler-overrides"],
    ["POST", "/chart"],
    ["POST", "/brep"],
  ];
  for (const [method, apiPath] of reachable) {
    it(`allows ${method} ${apiPath}`, () => assert.equal(allowed(method, apiPath), true));
  }

  it("matches the static part case-insensitively and takes a trailing slash, as Express does", () => {
    assert.equal(allowed("POST", "/Internal/Tool-Result"), true);
    assert.equal(allowed("POST", "/internal/tool-result/"), true);
  });
});

describe("isSandboxApiRequest — everything else is refused", () => {
  const refused: [string, string][] = [
    ["GET", "/secrets"],
    ["PUT", "/secrets"],
    ["PUT", "/config/mcp"],
    ["PUT", "/config/settings"],
    ["POST", "/config/scheduler-overrides"],
    ["PUT", "/sandbox"],
    ["POST", "/shutdown"],
    ["GET", "/remote-host"],
    ["POST", "/agent"],
    ["GET", "/config/client-tokens"],
    ["GET", "/internal/tool-result"],
    ["POST", "/diagnostics/report"],
    ["PATCH", "/skills/my-skill"],
    ["POST", "/skills/catalog/star"],
    ["POST", "/chart/extra"],
    ["POST", "/internal/tool-result-x"],
    ["POST", "/internal/tool-result/x"],
    ["POST", "/plugins/runtime/pkg/other"],
    ["POST", "/plugins/runtime/a/b/dispatch"],
    ["POST", "/mcp-tools"],
    ["POST", "/spreadsheet"],
  ];
  for (const [method, apiPath] of refused) {
    it(`refuses ${method} ${apiPath}`, () => assert.equal(allowed(method, apiPath), false));
  }

  it("refuses malformed paths rather than guessing", () => {
    for (const apiPath of [
      "",
      "/",
      "//internal/tool-result",
      "/internal//tool-result",
      "/internal/./tool-result",
      "/skills/..",
      "/skills/%2e%2e",
      "/skills/%E0%A4%A",
    ]) {
      assert.equal(allowed("GET", apiPath), false, apiPath);
      assert.equal(allowed("POST", apiPath), false, apiPath);
    }
  });

  it("refuses everything with no routes", () => {
    assert.equal(isSandboxApiRequest({ method: "POST", path: "/internal/tool-result" }, []), false);
  });
});

describe("resolvePrincipal — the sandbox token", () => {
  const noClients = () => [];
  it("resolves the sandbox token to the sandbox principal", () => {
    assert.deepEqual(resolvePrincipal("sb", "owner", noClients, "sb"), { kind: "sandbox" });
  });
  it("still resolves the owner token to the owner", () => {
    assert.deepEqual(resolvePrincipal("owner", "owner", noClients, "sb"), { kind: "owner" });
  });
  it("refuses the sandbox token before the owner token exists", () => {
    assert.equal(resolvePrincipal("sb", null, noClients, "sb"), null);
  });
  it("never matches an absent or empty sandbox token", () => {
    assert.equal(resolvePrincipal("", "owner", noClients, ""), null);
    assert.equal(resolvePrincipal("", "owner", noClients, null), null);
    assert.equal(resolvePrincipal(undefined, "owner", noClients, null), null);
  });
});

describe("sandbox token file", () => {
  beforeEach(() => __resetForTests());
  afterEach(() => __resetForTests());

  it("refuses to name the overlay before the file is written", () => {
    assert.throws(() => requireSandboxTokenFile(), /sandbox token file has not been written/);
  });

  it("writes a 0600 file outside the workspace, distinct from the owner token", async () => {
    const home = makeTempDir("mulmo-sandbox-token-");
    const owner = await generateAndWriteToken(path.join(home, "ws", ".session-token"));
    const filePath = sandboxTokenFilePath(4242, home);
    const sandbox = await generateAndWriteSandboxToken(filePath);
    assert.equal(filePath, path.join(home, ".mulmoclaude", "sandbox-token-4242"));
    assert.equal(readFileSync(filePath, "utf-8"), sandbox);
    assert.notEqual(sandbox, owner);
    assert.equal(getSandboxToken(), sandbox);
    assert.equal(requireSandboxTokenFile(), filePath);
    if (process.platform !== "win32") assert.equal(statSync(filePath).mode & 0o777, 0o600);
  });

  it("deletes its own file on shutdown", async () => {
    const filePath = sandboxTokenFilePath(4243, makeTempDir("mulmo-sandbox-token-"));
    await generateAndWriteSandboxToken(filePath);
    await deleteSandboxTokenFile();
    assert.equal(existsSync(filePath), false);
  });

  it("removes its file when the process exits without a graceful shutdown", async () => {
    const filePath = sandboxTokenFilePath(4244, makeTempDir("mulmo-sandbox-token-"));
    const tokenModule = pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../server/api/auth/token.ts")).href;
    const filePathLiteral = JSON.stringify(filePath);
    const script = [
      `const m = await import(${JSON.stringify(tokenModule)});`,
      `await m.generateAndWriteSandboxToken(${filePathLiteral});`,
      `const fs = await import("node:fs");`,
      `process.exit(fs.existsSync(${filePathLiteral}) ? ${WROTE_THEN_EXITED} : 1);`,
    ].join(" ");
    await assert.rejects(runFile(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script]), (err: unknown) => {
      assert.ok(err instanceof Error && "code" in err && err.code === WROTE_THEN_EXITED, "the child wrote the file, then exited");
      return true;
    });
    assert.equal(existsSync(filePath), false);
  });

  it("keys the file by process, so two servers handed the same port do not share one", () => {
    assert.notEqual(sandboxTokenFilePath(101, "/h"), sandboxTokenFilePath(102, "/h"));
    assert.equal(sandboxTokenFilePath(undefined, "/h"), sandboxTokenFilePath(process.pid, "/h"));
  });
});

describe("the Docker sandbox gets the sandbox token, never the owner's", () => {
  beforeEach(() => __resetForTests());
  afterEach(() => __resetForTests());

  it("puts the sandbox token in the broker's env under Docker and the owner token natively", async () => {
    const home = makeTempDir("mulmo-sandbox-broker-");
    const owner = await generateAndWriteToken(path.join(home, ".session-token"));
    const sandbox = await generateAndWriteSandboxToken(sandboxTokenFilePath(1, home));
    const docker = buildMulmoclaudeServer({ chatSessionId: "s", port: 1, activePlugins: [], useDocker: true });
    const native = buildMulmoclaudeServer({ chatSessionId: "s", port: 1, activePlugins: [], useDocker: false });
    assert.equal(docker.env.MULMOCLAUDE_AUTH_TOKEN, sandbox);
    assert.equal(native.env.MULMOCLAUDE_AUTH_TOKEN, owner);
  });

  it("gives the Docker broker no token at all when the sandbox token is missing", async () => {
    const home = makeTempDir("mulmo-sandbox-broker-");
    await generateAndWriteToken(path.join(home, ".session-token"));
    const docker = buildMulmoclaudeServer({ chatSessionId: "s", port: 1, activePlugins: [], useDocker: true });
    assert.equal(docker.env.MULMOCLAUDE_AUTH_TOKEN, undefined);
  });

  it("overlays the sandbox's .session-token read-only, after the workspace mount", () => {
    const args = dockerBindMountArgs({
      projectRoot: "/proj",
      packageRoot: "/proj",
      workspacePath: "/ws",
      claudeConfigMounts: CLAUDE_CONFIG_MOUNTS,
      packagesMount: [],
      platform: "linux",
      sandboxTokenFile: "/home/u/.mulmoclaude/sandbox-token-3001",
    });
    const overlay = args.indexOf(`/home/u/.mulmoclaude/sandbox-token-3001:${CONTAINER_WORKSPACE_PATH}/.session-token:ro`);
    const workspace = args.indexOf(`/ws:${CONTAINER_WORKSPACE_PATH}`);
    assert.ok(workspace >= 0, "expected the workspace mount");
    assert.ok(overlay > workspace, "expected the token overlay after the workspace mount");
    assert.equal(args[overlay - 1], "-v");
  });
});

describe("bearerAuth — the sandbox token on a real Express app", () => {
  const state = { base: "", owner: "", sandbox: "", close: (): void => undefined };

  beforeEach(async () => {
    __resetForTests();
    const home = makeTempDir("mulmo-sandbox-mw-");
    state.owner = await generateAndWriteToken(path.join(home, ".session-token"));
    state.sandbox = await generateAndWriteSandboxToken(sandboxTokenFilePath(1, home));
    const app = express();
    app.disable("x-powered-by");
    app.use("/api", bearerAuth);
    app.use("/api", (_req, res) => {
      res.json({ ok: true });
    });
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", () => resolve()));
    const address = server.address();
    if (address === null || typeof address === "string") throw new Error("expected a TCP address");
    state.base = `http://127.0.0.1:${address.port}`;
    state.close = () => server.close();
  });
  afterEach(() => {
    state.close();
    __resetForTests();
  });

  const statusOf = async (method: string, apiPath: string, token: string): Promise<number> => {
    const response = await fetch(`${state.base}${apiPath}`, { method, headers: { Authorization: `Bearer ${token}` } });
    return response.status;
  };

  it("lets the sandbox token reach what the broker calls", async () => {
    assert.equal(await statusOf("POST", "/api/internal/tool-result", state.sandbox), 200);
    assert.equal(await statusOf("POST", "/api/chart", state.sandbox), 200);
    assert.equal(await statusOf("GET", "/api/diagnostics/report", state.sandbox), 200);
  });

  it("refuses the sandbox token on secrets, settings and shutdown", async () => {
    assert.equal(await statusOf("GET", "/api/secrets", state.sandbox), 403);
    assert.equal(await statusOf("PUT", "/api/config/mcp", state.sandbox), 403);
    assert.equal(await statusOf("POST", "/api/shutdown", state.sandbox), 403);
  });

  it("leaves the owner token unrestricted", async () => {
    assert.equal(await statusOf("GET", "/api/secrets", state.owner), 200);
  });

  it("keeps the sandbox token off the sockets", () => {
    assert.equal(isSocketAuthorizedBearer(state.sandbox), false);
    assert.equal(isSocketAuthorizedBearer(state.owner), true);
  });
});
