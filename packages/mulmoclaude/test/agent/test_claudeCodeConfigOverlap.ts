// A sandboxed turn the host Claude config cannot safely serve is refused before
// its login is renewed (#3865).

import { after, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { linkSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AgentInput } from "../../server/agent/backend/types.js";
import type { TurnStart } from "../../server/agent/backend/claude-code.js";
import type { SandboxLogin } from "../../server/utils/claudeOauthEnv.js";
import { ROLES } from "../../src/config/roles.js";

const root = mkdtempSync(path.join(tmpdir(), "claude-overlap-"));
const holdsConfig = path.join(root, "workspace-with-config");
const apart = path.join(root, "workspace");
const configJson = path.join(root, "configured.json");
after(() => rmSync(root, { recursive: true, force: true }));

const LOGIN: SandboxLogin = { accessToken: "token", scopes: ["user:inference"] };

type Prepare = (input: AgentInput, login: () => Promise<SandboxLogin | null>) => Promise<TurnStart>;
const backend: { prepare: Prepare | null } = { prepare: null };
// The config dir is read once, when the env module loads: set it before the backend is imported.
before(async () => {
  process.env.CLAUDE_CONFIG_DIR = path.join(holdsConfig, ".claude");
  process.env.CLAUDE_CONFIG_JSON = configJson;
  const { prepareTurnStart } = await import("../../server/agent/backend/claude-code.js");
  backend.prepare = prepareTurnStart;
});

const input = (workspacePath: string, abortSignal = new AbortController().signal): AgentInput => ({
  systemPrompt: "",
  message: "hello",
  role: ROLES[0],
  workspacePath,
  sessionId: "overlap-test",
  port: 0,
  activePlugins: [],
  extraAllowedTools: [],
  abortSignal,
  useDocker: true,
});

async function prepare(workspacePath: string, login: () => Promise<SandboxLogin | null>, abortSignal?: AbortSignal): Promise<TurnStart> {
  assert.ok(backend.prepare);
  return backend.prepare(input(workspacePath, abortSignal), login);
}

describe("prepareTurnStart — host config inside the workspace", () => {
  it("refuses the turn without logging in", async () => {
    const login = mock.fn(async () => LOGIN);
    const start = await prepare(holdsConfig, login);
    assert.equal(login.mock.callCount(), 0);
    assert.equal(start.launch, null);
    assert.match(JSON.stringify(start.endWith), /Cannot start the sandbox: the Claude config .* overlaps/);
  });

  it("logs in and launches when the config is elsewhere", async () => {
    const login = mock.fn(async () => LOGIN);
    const start = await prepare(apart, login);
    assert.equal(login.mock.callCount(), 1);
    assert.deepEqual(start.endWith, []);
    assert.deepEqual(start.launch?.login, LOGIN);
  });
});

describe("prepareTurnStart — Stop around the login", () => {
  it("does not log in for a turn already stopped", async () => {
    const controller = new AbortController();
    controller.abort();
    const login = mock.fn(async () => LOGIN);
    const start = await prepare(apart, login, controller.signal);
    assert.equal(login.mock.callCount(), 0);
    assert.deepEqual(start, { endWith: [], launch: null });
  });

  it("launches nothing when Stop lands during the login", async () => {
    const controller = new AbortController();
    const login = mock.fn(async () => {
      controller.abort();
      return LOGIN;
    });
    const start = await prepare(apart, login, controller.signal);
    assert.equal(login.mock.callCount(), 1);
    assert.deepEqual(start, { endWith: [], launch: null });
  });
});

// A renewal replaces the login file with a new inode, which would hide both of these
// from the checks at sandbox start; they have to stop the turn before the login.
describe("prepareTurnStart — the login reachable by another name", () => {
  const loginFile = path.join(holdsConfig, ".claude", ".credentials.json");
  const withLogin = async (alias: () => void, check: () => Promise<void>): Promise<void> => {
    mkdirSync(path.dirname(loginFile), { recursive: true });
    writeFileSync(loginFile, "{}");
    alias();
    try {
      await check();
    } finally {
      rmSync(configJson, { force: true });
      rmSync(path.join(root, "second-name"), { force: true });
      rmSync(loginFile, { force: true });
    }
  };
  const refusedWithoutLogin = async (pattern: RegExp): Promise<void> => {
    const login = mock.fn(async () => LOGIN);
    const start = await prepare(apart, login);
    assert.equal(login.mock.callCount(), 0);
    assert.equal(start.launch, null);
    assert.match(JSON.stringify(start.endWith), pattern);
  };

  it("refuses a configured .claude.json that is the login", { skip: process.platform === "win32" }, async () => {
    await withLogin(
      () => symlinkSync(loginFile, configJson),
      () => refusedWithoutLogin(/is the host's Claude login/),
    );
  });

  it("refuses a login with a second hard link", { skip: process.platform === "win32" }, async () => {
    await withLogin(
      () => linkSync(loginFile, path.join(root, "second-name")),
      () => refusedWithoutLogin(/another hard link/),
    );
  });
});
