import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildDockerSpawnArgs, resolvePackageRoot, resolveWorkspaceRoot, type Platform } from "../../server/agent/config.js";
import { toDockerSource } from "../../server/agent/dockerMount.js";
import { sandboxClaudeConfigMounts } from "../../server/agent/sandboxClaudeConfigPlan.js";

// The sandbox's Claude config mounts as the spawn path builds them (#3865).
const CLAUDE_CONFIG_MOUNTS = sandboxClaudeConfigMounts({
  hostConfigDir: "/home/user/.claude",
  sandboxConfigDir: "/home/user/.mulmoclaude/sandbox-claude",
  hostEntries: [{ name: "settings.json", kind: "file" }],
  claudeJsonCopy: "/tmp/mulmoclaude-sandbox-claude-json/spawn/.claude.json",
});

// A fake filesystem: `dirs` exist; `files` exist with the given text. Paths are
// compared normalised, since the code builds them with `path.join` (`\` on Windows).
function probeOf(dirs: string[], files: Record<string, string>) {
  const texts = new Map(Object.entries(files).map(([file, text]) => [path.normalize(file), text]));
  const dirSet = new Set(dirs.map((dir) => path.normalize(dir)));
  return {
    exists: (target: string) => dirSet.has(path.normalize(target)) || texts.has(path.normalize(target)),
    readText: (target: string) => {
      const text = texts.get(path.normalize(target));
      if (text === undefined) throw new Error(`ENOENT ${target}`);
      return text;
    },
  };
}

// Real temporary trees carry the host's drive letter, which only the win32 mount rule accepts in `-v`.
const HOST_PLATFORM: Platform = process.platform;

const WORKSPACES = JSON.stringify({ private: true, workspaces: ["packages/*"] });

describe("resolveWorkspaceRoot", () => {
  it("is the package root itself when it holds packages/ (today's dev layout and an install from source)", () => {
    assert.equal(resolveWorkspaceRoot("/repo", probeOf(["/repo/packages"], {})), "/repo");
  });

  it("is the monorepo root when the package lives under that root's packages/ (the layout after the move)", () => {
    const probe = probeOf(["/repo/packages"], { "/repo/package.json": WORKSPACES });
    assert.equal(resolveWorkspaceRoot("/repo/packages/mulmoclaude", probe), "/repo");
  });

  it("is null for an npx install, even inside a consumer's own monorepo", () => {
    const probe = probeOf(["/consumer/packages"], { "/consumer/package.json": WORKSPACES });
    assert.equal(resolveWorkspaceRoot("/consumer/node_modules/mulmoclaude", probe), null);
  });

  it("is null when the would-be root lacks packages/, declares no workspaces, or has an unreadable package.json", () => {
    const pkg = "/repo/packages/mulmoclaude";
    assert.equal(resolveWorkspaceRoot(pkg, probeOf([], { "/repo/package.json": WORKSPACES })), null);
    assert.equal(resolveWorkspaceRoot(pkg, probeOf(["/repo/packages"], { "/repo/package.json": '{"name":"x"}' })), null);
    assert.equal(resolveWorkspaceRoot(pkg, probeOf(["/repo/packages"], { "/repo/package.json": "{not json" })), null);
    assert.equal(resolveWorkspaceRoot(pkg, probeOf(["/repo/packages"], {})), null);
  });
});

describe("buildDockerSpawnArgs in the layout after the move", () => {
  // repo/ holds node_modules (hoisted) and packages/; the app is repo/packages/mulmoclaude.
  function movedRepo(context: TestContext): { repo: string; app: string } {
    const repo = mkdtempSync(path.join(tmpdir(), "mc-moved-"));
    context.after(() => rmSync(repo, { recursive: true, force: true }));
    const write = (relative: string, body: string) => {
      mkdirSync(path.dirname(path.join(repo, relative)), { recursive: true });
      writeFileSync(path.join(repo, relative), body);
    };
    write("package.json", WORKSPACES);
    write("packages/core/package.json", '{"name":"@mulmoclaude/core"}');
    write("packages/mulmoclaude/package.json", '{"name":"mulmoclaude"}');
    write("packages/mulmoclaude/node_modules/.yarn-integrity", "");
    return { repo, app: path.join(repo, "packages", "mulmoclaude") };
  }
  const params = (repo: string, app: string, platform: Platform) => ({
    workspacePath: "/ws",
    cliArgs: [],
    uid: 501,
    gid: 20,
    platform,
    chatSessionId: "s",
    claudeConfigMounts: CLAUDE_CONFIG_MOUNTS,
    login: null,
    sandboxTokenFile: "/home/me/.mulmoclaude/sandbox-token-3001",
    projectRoot: repo,
    packageRoot: app,
  });
  const toDocker = (hostPath: string): string => toDockerSource(hostPath, HOST_PLATFORM);

  it("mounts the app's server/src from the package, node_modules and packages/ from the repo", (context) => {
    const { repo, app } = movedRepo(context);
    const args = buildDockerSpawnArgs(params(repo, app, HOST_PLATFORM));
    assert.ok(args.includes(`${toDocker(path.join(app, "server"))}:/app/server:ro`));
    assert.ok(args.includes(`${toDocker(path.join(repo, "node_modules"))}:/app/node_modules:ro`));
    assert.ok(args.includes(`${toDocker(path.join(repo, "packages"))}:/app/packages:ro`));
  });

  it("adds the per-package mounts on Windows and never the whole nested node_modules, which would collide with them", (context) => {
    const { repo, app } = movedRepo(context);
    const args = buildDockerSpawnArgs(params(repo, app, "win32"));
    assert.ok(args.some((token) => token.endsWith("/app/pkg_modules/@mulmoclaude/core:ro")));
    assert.ok(!args.some((token) => token.endsWith(":/app/pkg_modules:ro")));
  });
});

describe("resolvePackageRoot", () => {
  const has =
    (...files: string[]) =>
    (target: string): boolean =>
      files.includes(target);

  it("is the code root when it holds package.json (dev, and an npx install today)", () => {
    assert.equal(resolvePackageRoot("/repo", has(path.join("/repo", "package.json"))), "/repo");
  });

  it("is the package above a code root compiled into a subdirectory of it", () => {
    const pkg = path.join("/consumer", "node_modules", "mulmoclaude");
    assert.equal(resolvePackageRoot(path.join(pkg, "dist"), has(path.join(pkg, "package.json"))), pkg);
  });

  it("falls back to the code root when nothing above it holds a package.json", () => {
    assert.equal(
      resolvePackageRoot("/x/dist", () => false),
      "/x/dist",
    );
  });
});

describe("buildDockerSpawnArgs with the code compiled into the package's dist/", () => {
  // consumer/node_modules/mulmoclaude holds package.json and a nested node_modules; the code runs from its dist/.
  function packagedInstall(context: TestContext): { consumer: string; pkg: string; code: string } {
    const consumer = mkdtempSync(path.join(tmpdir(), "mc-dist-"));
    context.after(() => rmSync(consumer, { recursive: true, force: true }));
    const pkg = path.join(consumer, "node_modules", "mulmoclaude");
    const code = path.join(pkg, "dist");
    mkdirSync(path.join(code, "server"), { recursive: true });
    mkdirSync(path.join(code, "src"), { recursive: true });
    mkdirSync(path.join(pkg, "node_modules"), { recursive: true });
    writeFileSync(path.join(pkg, "package.json"), '{"name":"mulmoclaude"}');
    return { consumer, pkg, code };
  }
  const toDocker = (hostPath: string): string => toDockerSource(hostPath, HOST_PLATFORM);

  it("mounts server/src from the code root and the nested node_modules from the package root it finds", (context) => {
    const { consumer, pkg, code } = packagedInstall(context);
    const args = buildDockerSpawnArgs({
      workspacePath: "/ws",
      cliArgs: [],
      uid: 501,
      gid: 20,
      platform: HOST_PLATFORM,
      chatSessionId: "s",
      claudeConfigMounts: CLAUDE_CONFIG_MOUNTS,
      login: null,
      sandboxTokenFile: "/home/me/.mulmoclaude/sandbox-token-3001",
      projectRoot: consumer,
      codeRoot: code,
    });
    assert.ok(args.includes(`${toDocker(path.join(code, "server"))}:/app/server:ro`));
    assert.ok(args.includes(`${toDocker(path.join(code, "src"))}:/app/src:ro`));
    assert.ok(args.includes(`${toDocker(path.join(pkg, "node_modules"))}:/app/pkg_modules:ro`));
    assert.ok(!args.some((token) => token.endsWith(":/app/packages:ro")));
  });
});
