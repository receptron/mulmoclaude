// The sandbox's own Claude config dir, prepared on a real filesystem (#3865).

import { after, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  prepareSandboxClaudeConfig,
  removeSandboxClaudeStaging,
  sandboxClaudeConfigPaths,
  type SandboxClaudeConfigPaths,
} from "../../server/agent/sandboxClaudeConfig.js";

const posixOnly = { skip: process.platform === "win32" };
const OWNER_ONLY_FILE_MODE = 0o600;
const PERMISSION_BITS = 0o777;
const CLAUDE_JSON = JSON.stringify({ hasCompletedOnboarding: true, projects: {} });

const root = mkdtempSync(path.join(tmpdir(), "sandbox-claude-config-"));
after(() => rmSync(root, { recursive: true, force: true }));

function freshHome(): SandboxClaudeConfigPaths {
  const home = mkdtempSync(path.join(root, "home-"));
  const hostConfigDir = path.join(home, ".claude");
  mkdirSync(path.join(hostConfigDir, "plugins"), { recursive: true });
  mkdirSync(path.join(hostConfigDir, "projects"), { recursive: true });
  writeFileSync(path.join(hostConfigDir, "settings.json"), "{}");
  writeFileSync(path.join(hostConfigDir, ".credentials.json"), "{}");
  writeFileSync(path.join(home, ".claude.json"), CLAUDE_JSON);
  return { ...sandboxClaudeConfigPaths(home), stagingRoot: path.join(home, "staging") };
}

// Everything under a directory, with each entry's kind, so "unchanged" means the whole tree.
function snapshot(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf-8" })
    .sort()
    .map((name) => `${name}:${lstatSync(path.join(dir, name)).isDirectory() ? "d" : "f"}`);
}

describe("prepareSandboxClaudeConfig", () => {
  const state = { paths: freshHome() };
  beforeEach(() => {
    state.paths = freshHome();
  });

  it("puts the sandbox's config under ~/.mulmoclaude, apart from the host's", () => {
    const { sandboxConfigDir, hostConfigDir } = state.paths;
    assert.equal(path.basename(path.dirname(sandboxConfigDir)), ".mulmoclaude");
    assert.notEqual(path.dirname(sandboxConfigDir), hostConfigDir);
  });

  it("creates the sandbox dir and a target for each shared entry, of the same kind", () => {
    prepareSandboxClaudeConfig(state.paths);
    const { sandboxConfigDir } = state.paths;
    assert.ok(statSync(path.join(sandboxConfigDir, "plugins")).isDirectory());
    assert.ok(statSync(path.join(sandboxConfigDir, "settings.json")).isFile());
    assert.equal(existsSync(path.join(sandboxConfigDir, ".credentials.json")), false);
    assert.equal(existsSync(path.join(sandboxConfigDir, "projects")), false);
  });

  it("leaves the host's config untouched", () => {
    const before = snapshot(state.paths.hostConfigDir);
    prepareSandboxClaudeConfig(state.paths);
    assert.deepEqual(snapshot(state.paths.hostConfigDir), before);
  });

  it("hands the container a private copy of .claude.json, not the host's file", () => {
    const { mounts } = prepareSandboxClaudeConfig(state.paths);
    const copy = mounts.find((mount) => mount.containerPath === "/home/node/.claude.json");
    assert.ok(copy);
    assert.notEqual(copy.hostPath, state.paths.hostClaudeJson);
    assert.equal(readFileSync(copy.hostPath, "utf-8"), CLAUDE_JSON);
  });

  it("writes the copy owner-only", posixOnly, () => {
    const { mounts } = prepareSandboxClaudeConfig(state.paths);
    const copy = mounts.find((mount) => mount.containerPath === "/home/node/.claude.json");
    assert.ok(copy);
    assert.equal(statSync(copy.hostPath).mode & PERMISSION_BITS, OWNER_ONLY_FILE_MODE);
  });

  it("gives each spawn its own copy, and removing one leaves the other", () => {
    const first = prepareSandboxClaudeConfig(state.paths);
    const second = prepareSandboxClaudeConfig(state.paths);
    assert.notEqual(first.stagingDir, second.stagingDir);
    removeSandboxClaudeStaging(first.stagingDir);
    assert.equal(existsSync(first.stagingDir), false);
    assert.ok(existsSync(second.stagingDir));
  });

  it("recreates a target the sandbox replaced with the wrong kind", () => {
    const { sandboxConfigDir } = state.paths;
    mkdirSync(path.join(sandboxConfigDir, "settings.json"), { recursive: true });
    writeFileSync(path.join(sandboxConfigDir, "plugins"), "not a dir");
    prepareSandboxClaudeConfig(state.paths);
    assert.ok(statSync(path.join(sandboxConfigDir, "settings.json")).isFile());
    assert.ok(statSync(path.join(sandboxConfigDir, "plugins")).isDirectory());
  });

  it("replaces a link planted as a target instead of following it", posixOnly, () => {
    const { sandboxConfigDir, hostConfigDir } = state.paths;
    mkdirSync(sandboxConfigDir, { recursive: true });
    symlinkSync(path.join(hostConfigDir, "settings.json"), path.join(sandboxConfigDir, "settings.json"));
    prepareSandboxClaudeConfig(state.paths);
    assert.ok(lstatSync(path.join(sandboxConfigDir, "settings.json")).isFile());
    assert.equal(readFileSync(path.join(hostConfigDir, "settings.json"), "utf-8"), "{}");
  });

  it("does not share a host entry that is a link", posixOnly, () => {
    const { hostConfigDir } = state.paths;
    symlinkSync(path.join(hostConfigDir, "plugins"), path.join(hostConfigDir, "skills"));
    const { mounts } = prepareSandboxClaudeConfig(state.paths);
    assert.equal(
      mounts.some((mount) => mount.containerPath.endsWith("/skills")),
      false,
    );
  });

  it("throws and leaves no staging behind when the host has no .claude.json", () => {
    rmSync(state.paths.hostClaudeJson);
    assert.throws(() => prepareSandboxClaudeConfig(state.paths), { code: "ENOENT" });
    const staged = existsSync(state.paths.stagingRoot) ? readdirSync(state.paths.stagingRoot) : [];
    assert.deepEqual(staged, []);
  });
});
