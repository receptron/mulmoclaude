// The renewal CLI launch, with a recording PTY: every launch is a billed session.

import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { renewTokenViaPty, type PtyLaunchOptions, type PtyRenewalDeps, type RenewalPty } from "../../server/system/credentials.js";
import { claudeBinPath } from "../../server/utils/claudeBin.js";

const root = mkdtempSync(path.join(tmpdir(), "pty-renewal-"));
after(() => rmSync(root, { recursive: true, force: true }));

const VALID_LOGIN = JSON.stringify({ claudeAiOauth: { accessToken: "a", refreshToken: "r", expiresAt: Date.now() + 3_600_000 } });

interface Launch {
  file: string;
  options: PtyLaunchOptions;
}

function recordingDeps(): { deps: PtyRenewalDeps; launches: Launch[] } {
  const home = mkdtempSync(path.join(root, "home-"));
  const configDir = path.join(home, ".claude");
  const cwd = path.join(home, "server");
  mkdirSync(path.join(cwd, ".claude"), { recursive: true });
  mkdirSync(configDir);
  const launches: Launch[] = [];
  const fakePty: RenewalPty = { onExit: () => undefined, onData: () => undefined, write: () => undefined, kill: () => undefined };
  const deps: PtyRenewalDeps = {
    loadSpawn: async () => (file, _args, options) => {
      launches.push({ file, options });
      return fakePty;
    },
    cwd,
    configDir,
  };
  return { deps, launches };
}

describe("renewTokenViaPty", () => {
  it("launches the resolved CLI in the server's directory with the filtered environment", async () => {
    const { deps, launches } = recordingDeps();
    process.env.ANTHROPIC_API_KEY = "must-not-reach-the-cli";
    try {
      assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, deps), true);
    } finally {
      delete process.env.ANTHROPIC_API_KEY;
    }
    assert.equal(launches.length, 1);
    const [launch] = launches;
    assert.ok(launch);
    assert.equal(launch.file, claudeBinPath());
    assert.equal(launch.options.cwd, deps.cwd);
    assert.equal(launch.options.env.ANTHROPIC_API_KEY, undefined);
    assert.equal(launch.options.env.PATH, process.env.PATH);
  });

  it("launches nothing when the profile settings select another auth", async () => {
    const { deps, launches } = recordingDeps();
    writeFileSync(path.join(deps.configDir, "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_USE_VERTEX: "1" } }));
    assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, deps), false);
    assert.equal(launches.length, 0);
  });

  it("launches nothing when the project settings cannot be read safely", { skip: process.platform === "win32", timeout: 5000 }, async () => {
    const { deps, launches } = recordingDeps();
    execFileSync("mkfifo", [path.join(deps.cwd, ".claude", "settings.local.json")]);
    assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, deps), false);
    assert.equal(launches.length, 0);
  });

  it("is false without node-pty", async () => {
    const { deps } = recordingDeps();
    assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, { ...deps, loadSpawn: async () => null }), false);
  });
});
