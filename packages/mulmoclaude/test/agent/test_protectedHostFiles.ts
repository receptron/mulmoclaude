import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isProtectedHostFile } from "../../server/agent/protectedHostFiles.js";
import type { SandboxClaudeConfigPaths } from "../../server/agent/sandboxClaudeConfig.js";

describe("isProtectedHostFile", () => {
  let home: string;
  const inHome = (...segments: string[]): string => path.join(home, ...segments);
  // Spelled out: the production defaults follow CLAUDE_CONFIG_DIR, which the machine running this may set.
  const configAt = (hostConfigDir: string, hostClaudeJson: string): SandboxClaudeConfigPaths => ({
    hostConfigDir,
    hostClaudeJson,
    cliClaudeJson: hostClaudeJson,
    loginFiles: [path.join(hostConfigDir, ".credentials.json"), inHome(".claude", ".credentials.json")],
    sandboxConfigDir: inHome(".mulmoclaude", "sandbox-claude"),
    stagingRoot: home,
  });
  const isProtected = (target: string, config = configAt(inHome(".claude"), inHome(".claude.json"))): boolean => isProtectedHostFile(target, home, config);

  before(async () => {
    home = await realpath(await mkdtemp(path.join(tmpdir(), "mulmo-protected-")));
    await Promise.all([inHome(".claude"), inHome(".config", "gh"), inHome("dotfiles"), inHome("project")].map((dir) => mkdir(dir, { recursive: true })));
    await Promise.all(
      [inHome(".claude.json"), inHome(".claude", ".credentials.json"), inHome("dotfiles", "settings.json"), inHome("project", "package.json")].map((file) =>
        writeFile(file, "{}"),
      ),
    );
    await symlink(inHome("dotfiles", "settings.json"), inHome(".claude", "settings.json"));
  });

  after(() => rm(home, { recursive: true, force: true }));

  it("covers the login, the config, and where a config link leads", () => {
    assert.equal(isProtected(inHome(".claude", ".credentials.json")), true);
    assert.equal(isProtected(inHome(".claude.json")), true);
    assert.equal(isProtected(inHome("dotfiles", "settings.json")), true);
  });

  it("covers credential folders, including files that do not exist yet", () => {
    assert.equal(isProtected(inHome(".config", "gh", "hosts.json")), true);
    assert.equal(isProtected(inHome(".docker", "config.json")), true);
  });

  it("keeps the default profile covered when another one is configured", () => {
    const elsewhere = configAt(inHome("other-profile"), inHome("other-profile", ".claude.json"));
    assert.equal(isProtected(inHome(".claude.json"), elsewhere), true);
    assert.equal(isProtected(inHome(".claude", "settings.json"), elsewhere), true);
    assert.equal(isProtected(inHome("other-profile", "settings.json"), elsewhere), true);
  });

  it("throws rather than answering when the config cannot be listed", () => {
    const notAFolder = configAt(inHome("project", "package.json"), inHome(".claude.json"));
    assert.throws(() => isProtected(inHome("dotfiles", "other.json"), notAFolder), /ENOTDIR/);
  });

  it("leaves ordinary files and look-alike names alone", () => {
    assert.equal(isProtected(inHome("project", "package.json")), false);
    assert.equal(isProtected(inHome("dotfiles", "other.json")), false);
    assert.equal(isProtected(inHome(".claude-notes", "a.json")), false);
    assert.equal(isProtected(inHome(".config", "other", "a.json")), false);
  });
});
