// The renewal CLI launch, with a recording PTY: every launch is a billed session.

import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { renewTokenViaPty, type PtyLaunchOptions, type PtyRenewalDeps, type RenewalPty } from "../../server/system/credentials.js";
import { ONE_HOUR_MS } from "../../server/utils/time.js";

const root = mkdtempSync(path.join(tmpdir(), "pty-renewal-"));
after(() => rmSync(root, { recursive: true, force: true }));

const VALID_LOGIN = JSON.stringify({ claudeAiOauth: { accessToken: "a", refreshToken: "r", expiresAt: Date.now() + ONE_HOUR_MS } });
const EXPIRED_LOGIN = JSON.stringify({ claudeAiOauth: { accessToken: "a", refreshToken: "r", expiresAt: Date.now() - ONE_HOUR_MS } });
const RESOLVED_CLI = path.join(root, "resolved", "claude.exe");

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
    binPath: () => RESOLVED_CLI,
    cwd,
    configDir,
  };
  return { deps, launches };
}

// Windows looks environment names up ignoring case, so PATH may arrive as `Path`.
const envValue = (env: Readonly<Record<string, string | undefined>>, name: string): string | undefined =>
  Object.entries(env).find(([key]) => (process.platform === "win32" ? key.toUpperCase() === name : key === name))?.[1];

const settingsPaths = (deps: PtyRenewalDeps): string[] => [
  path.join(deps.configDir, "settings.json"),
  path.join(deps.cwd, ".claude", "settings.json"),
  path.join(deps.cwd, ".claude", "settings.local.json"),
];

describe("renewTokenViaPty", () => {
  it("launches the resolved CLI in the server's directory with the filtered environment", async () => {
    const { deps, launches } = recordingDeps();
    process.env.ANTHROPIC_API_KEY = "must-not-reach-the-cli";
    try {
      assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, deps), "responded");
    } finally {
      delete process.env.ANTHROPIC_API_KEY;
    }
    assert.equal(launches.length, 1);
    const [launch] = launches;
    assert.ok(launch);
    assert.equal(launch.file, RESOLVED_CLI);
    assert.equal(launch.options.cwd, deps.cwd);
    assert.equal(envValue(launch.options.env, "ANTHROPIC_API_KEY"), undefined);
    assert.equal(envValue(launch.options.env, "PATH"), envValue({ ...process.env }, "PATH"));
  });

  it("launches nothing when any of the three settings files selects another auth", async () => {
    await Promise.all(
      [0, 1, 2].map(async (index) => {
        const { deps, launches } = recordingDeps();
        writeFileSync(settingsPaths(deps)[index] ?? "", JSON.stringify({ env: { CLAUDE_CODE_USE_VERTEX: "1" } }));
        assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, deps), "blocked");
        assert.equal(launches.length, 0, `settings file ${index}`);
      }),
    );
  });

  it("launches nothing when any of the three settings files cannot be judged", async () => {
    await Promise.all(
      [0, 1, 2].map(async (index) => {
        const { deps, launches } = recordingDeps();
        writeFileSync(settingsPaths(deps)[index] ?? "", "{");
        assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, deps), "blocked");
        assert.equal(launches.length, 0, `settings file ${index}`);
      }),
    );
  });

  // A directory, not a FIFO: refused the same way, and it cannot hang this runner.
  it("launches nothing when a settings path is not a regular file", async () => {
    const { deps, launches } = recordingDeps();
    mkdirSync(settingsPaths(deps)[2] ?? "");
    assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, deps), "blocked");
    assert.equal(launches.length, 0);
  });

  it("judges the settings after node-pty has loaded, so a change during the load blocks the launch", async () => {
    const { deps, launches } = recordingDeps();
    const { loadSpawn } = deps;
    const changingDeps: PtyRenewalDeps = {
      ...deps,
      loadSpawn: async () => {
        writeFileSync(settingsPaths(deps)[0] ?? "", "{");
        return loadSpawn();
      },
    };
    assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, changingDeps), "blocked");
    assert.equal(launches.length, 0);
  });

  it("judges the settings after resolving the CLI, so a change during the lookup blocks the launch", async () => {
    const { deps, launches } = recordingDeps();
    const resolvingDeps: PtyRenewalDeps = {
      ...deps,
      binPath: () => {
        writeFileSync(settingsPaths(deps)[1] ?? "", JSON.stringify({ env: { CLAUDE_CODE_USE_VERTEX: "1" } }));
        return RESOLVED_CLI;
      },
    };
    assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, resolvingDeps), "blocked");
    assert.equal(launches.length, 0);
  });

  it("fails when the CLI exits before the store holds a valid token", async () => {
    const { deps, launches } = recordingDeps();
    const exitingPty: RenewalPty = { onExit: (listener) => listener(), onData: () => undefined, write: () => undefined, kill: () => undefined };
    const exitingDeps: PtyRenewalDeps = {
      ...deps,
      loadSpawn: async () => (file, _args, options) => {
        launches.push({ file, options });
        return exitingPty;
      },
    };
    assert.equal(await renewTokenViaPty(async () => EXPIRED_LOGIN, exitingDeps), "failed");
    assert.equal(launches.length, 1);
  });

  it("fails without node-pty", async () => {
    const { deps } = recordingDeps();
    assert.equal(await renewTokenViaPty(async () => VALID_LOGIN, { ...deps, loadSpawn: async () => null }), "failed");
  });
});
