import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildDockerSpawnArgs, resolveWorkspaceRoot, type Platform } from "../../server/agent/config.js";

// A fake filesystem: `dirs` exist; `files` exist with the given text.
function probeOf(dirs: string[], files: Record<string, string>) {
  return {
    exists: (target: string) => dirs.includes(target) || target in files,
    readText: (target: string) => {
      const text = files[target];
      if (text === undefined) throw new Error(`ENOENT ${target}`);
      return text;
    },
  };
}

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
    homeDir: "/home/me",
    projectRoot: repo,
    packageRoot: app,
  });
  const toDocker = (hostPath: string): string => hostPath.replace(/\\/g, "/");

  it("mounts the app's server/src from the package, node_modules and packages/ from the repo", (context) => {
    const { repo, app } = movedRepo(context);
    const args = buildDockerSpawnArgs(params(repo, app, "darwin"));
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
