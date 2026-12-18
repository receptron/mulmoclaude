import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isProtectedHostFile } from "../../server/agent/protectedHostFiles.js";
import { sandboxClaudeConfigPaths } from "../../server/agent/sandboxClaudeConfig.js";

describe("isProtectedHostFile", () => {
  let home: string;
  const inHome = (...segments: string[]): string => path.join(home, ...segments);
  const isProtected = (target: string): boolean => isProtectedHostFile(target, home, sandboxClaudeConfigPaths(home));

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

  it("leaves ordinary files and look-alike names alone", () => {
    assert.equal(isProtected(inHome("project", "package.json")), false);
    assert.equal(isProtected(inHome("dotfiles", "other.json")), false);
    assert.equal(isProtected(inHome(".claude-notes", "a.json")), false);
    assert.equal(isProtected(inHome(".config", "other", "a.json")), false);
  });
});
