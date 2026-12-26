// The sandbox's own Claude config dir, prepared on a real filesystem (#3865).

import { after, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { EventEmitter } from "node:events";
import {
  assertMountBoundary,
  dockerSpawnEnv,
  prepareSandboxClaudeConfig,
  removeOnClose,
  removeSandboxClaudeStaging,
  sandboxClaudeConfigPaths,
  sandboxConfigRefusal,
  type SandboxClaudeConfigPaths,
} from "../../server/agent/sandboxClaudeConfig.js";

const posixOnly = { skip: process.platform === "win32" };
const OWNER_ONLY_FILE_MODE = 0o600;
const OWNER_ONLY_DIR_MODE = 0o700;
const PERMISSION_BITS = 0o777;
/** What a shared temp dir looks like to its other users: traversable. */
const SHARED_TMP_MODE = 0o755;
const CLAUDE_JSON = JSON.stringify({ hasCompletedOnboarding: true, projects: {} });

const root = mkdtempSync(path.join(tmpdir(), "sandbox-claude-config-"));
const WORKSPACE = path.join(root, "workspace");
after(() => rmSync(root, { recursive: true, force: true }));

function freshHome(): SandboxClaudeConfigPaths {
  const home = mkdtempSync(path.join(root, "home-"));
  const hostConfigDir = path.join(home, ".claude");
  mkdirSync(path.join(hostConfigDir, "plugins"), { recursive: true });
  mkdirSync(path.join(hostConfigDir, "projects"), { recursive: true });
  writeFileSync(path.join(hostConfigDir, "settings.json"), "{}");
  writeFileSync(path.join(hostConfigDir, ".credentials.json"), "{}");
  writeFileSync(path.join(home, ".claude.json"), CLAUDE_JSON);
  const stagingRoot = path.join(home, "staging");
  mkdirSync(stagingRoot, { mode: SHARED_TMP_MODE });
  // Explicit host paths: the defaults follow CLAUDE_CONFIG_DIR, and these tests write and delete under them.
  return {
    ...sandboxClaudeConfigPaths(home),
    hostConfigDir,
    hostClaudeJson: path.join(home, ".claude.json"),
    cliClaudeJson: path.join(home, ".claude.json"),
    loginFiles: [path.join(hostConfigDir, ".credentials.json")],
    stagingRoot,
  };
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
    prepareSandboxClaudeConfig(WORKSPACE, state.paths);
    const { sandboxConfigDir } = state.paths;
    assert.ok(statSync(path.join(sandboxConfigDir, "plugins")).isDirectory());
    assert.ok(statSync(path.join(sandboxConfigDir, "settings.json")).isFile());
    assert.equal(existsSync(path.join(sandboxConfigDir, ".credentials.json")), false);
    assert.equal(existsSync(path.join(sandboxConfigDir, "projects")), false);
  });

  it("leaves the host's config untouched", () => {
    const before = snapshot(state.paths.hostConfigDir);
    prepareSandboxClaudeConfig(WORKSPACE, state.paths);
    assert.deepEqual(snapshot(state.paths.hostConfigDir), before);
  });

  it("hands the container a private copy of .claude.json, not the host's file", () => {
    const { mounts } = prepareSandboxClaudeConfig(WORKSPACE, state.paths);
    const copy = mounts.find((mount) => mount.containerPath === "/home/node/.claude.json");
    assert.ok(copy);
    assert.notEqual(copy.hostPath, state.paths.hostClaudeJson);
    assert.equal(readFileSync(copy.hostPath, "utf-8"), CLAUDE_JSON);
  });

  it("writes the copy owner-only", posixOnly, () => {
    const { mounts } = prepareSandboxClaudeConfig(WORKSPACE, state.paths);
    const copy = mounts.find((mount) => mount.containerPath === "/home/node/.claude.json");
    assert.ok(copy);
    assert.equal(statSync(copy.hostPath).mode & PERMISSION_BITS, OWNER_ONLY_FILE_MODE);
  });

  it("gives each spawn its own copy, and removing one leaves the other", () => {
    const first = prepareSandboxClaudeConfig(WORKSPACE, state.paths);
    const second = prepareSandboxClaudeConfig(WORKSPACE, state.paths);
    assert.notEqual(first.stagingDir, second.stagingDir);
    removeSandboxClaudeStaging(first.stagingDir);
    assert.equal(existsSync(first.stagingDir), false);
    assert.ok(existsSync(second.stagingDir));
  });

  it("recreates a target the sandbox replaced with the wrong kind", () => {
    const { sandboxConfigDir } = state.paths;
    mkdirSync(path.join(sandboxConfigDir, "settings.json"), { recursive: true });
    writeFileSync(path.join(sandboxConfigDir, "plugins"), "not a dir");
    prepareSandboxClaudeConfig(WORKSPACE, state.paths);
    assert.ok(statSync(path.join(sandboxConfigDir, "settings.json")).isFile());
    assert.ok(statSync(path.join(sandboxConfigDir, "plugins")).isDirectory());
  });

  it("replaces a link planted as a target instead of following it", posixOnly, () => {
    const { sandboxConfigDir, hostConfigDir } = state.paths;
    mkdirSync(sandboxConfigDir, { recursive: true });
    symlinkSync(path.join(hostConfigDir, "settings.json"), path.join(sandboxConfigDir, "settings.json"));
    prepareSandboxClaudeConfig(WORKSPACE, state.paths);
    assert.ok(lstatSync(path.join(sandboxConfigDir, "settings.json")).isFile());
    assert.equal(readFileSync(path.join(hostConfigDir, "settings.json"), "utf-8"), "{}");
  });

  it("does not share a host entry that is a link", posixOnly, () => {
    const { hostConfigDir } = state.paths;
    symlinkSync(path.join(hostConfigDir, "plugins"), path.join(hostConfigDir, "skills"));
    const { mounts } = prepareSandboxClaudeConfig(WORKSPACE, state.paths);
    assert.equal(
      mounts.some((mount) => mount.containerPath.endsWith("/skills")),
      false,
    );
  });

  it("throws and leaves no staging behind when the host has no .claude.json", () => {
    rmSync(state.paths.hostClaudeJson);
    assert.throws(() => prepareSandboxClaudeConfig(WORKSPACE, state.paths), { code: "ENOENT" });
    const staged = existsSync(state.paths.stagingRoot) ? readdirSync(state.paths.stagingRoot) : [];
    assert.deepEqual(staged, []);
  });
});

describe("prepareSandboxClaudeConfig — an unreadable host entry", () => {
  // Root reads through any mode, so the case cannot be set up there.
  it("fails instead of silently dropping the overlay", { skip: process.platform === "win32" || process.getuid?.() === 0 }, () => {
    const paths = freshHome();
    chmodSync(paths.hostConfigDir, 0);
    try {
      assert.throws(() => prepareSandboxClaudeConfig(WORKSPACE, paths), /could not be checked \(EACCES/);
    } finally {
      chmodSync(paths.hostConfigDir, PERMISSION_BITS);
    }
  });
});

describe("dockerSpawnEnv", () => {
  const TOKEN_ENV = "CLAUDE_CODE_OAUTH_TOKEN";
  const SCOPES_ENV = "CLAUDE_CODE_OAUTH_SCOPES";
  const LOGIN = { accessToken: "access-token", scopes: [] };
  const SCOPED_LOGIN = { accessToken: "access-token", scopes: ["user:inference", "user:mcp_servers"] };

  it("hands docker the token's scopes beside it, in place of the server's own", () => {
    const env = dockerSpawnEnv({ [SCOPES_ENV]: "other" }, SCOPED_LOGIN, "linux");
    assert.deepEqual(env, { [TOKEN_ENV]: "access-token", [SCOPES_ENV]: "user:inference user:mcp_servers" });
  });

  it("leaves the server's scopes for a SANDBOX_ENV that names them when the login records none", () => {
    assert.deepEqual(dockerSpawnEnv({ [SCOPES_ENV]: "other" }, LOGIN, "linux"), { [TOKEN_ENV]: "access-token", [SCOPES_ENV]: "other" });
  });

  it("hands docker the access token under the name the argv passes", () => {
    const env = dockerSpawnEnv({ PATH: "/bin" }, LOGIN, "linux");
    assert.deepEqual(env, { PATH: "/bin", [TOKEN_ENV]: "access-token" });
  });

  it("replaces a token already in the server's environment with the host login", () => {
    assert.equal(dockerSpawnEnv({ [TOKEN_ENV]: "server-wide" }, LOGIN, "linux")[TOKEN_ENV], "access-token");
  });

  it("leaves the environment as it is without a login", () => {
    assert.deepEqual(dockerSpawnEnv({ PATH: "/bin", [TOKEN_ENV]: "server-wide" }, null, "linux"), { PATH: "/bin", [TOKEN_ENV]: "server-wide" });
  });

  it("on Windows, replaces the variable under any spelling of its name", () => {
    const env = dockerSpawnEnv({ Path: "C:\\bin", claude_code_oauth_token: "server-wide" }, LOGIN, "win32");
    assert.deepEqual(env, { Path: "C:\\bin", [TOKEN_ENV]: "access-token" });
  });

  it("elsewhere, leaves a differently spelled variable alone: it is another variable", () => {
    const env = dockerSpawnEnv({ claude_code_oauth_token: "other" }, LOGIN, "linux");
    assert.deepEqual(env, { claude_code_oauth_token: "other", [TOKEN_ENV]: "access-token" });
  });

  it("does not change the environment it was given", () => {
    const hostEnv = { PATH: "/bin" };
    dockerSpawnEnv(hostEnv, LOGIN, "linux");
    assert.deepEqual(hostEnv, { PATH: "/bin" });
  });
});

describe("removeOnClose", () => {
  it("runs every cleanup when the container exits, not before", () => {
    const child = new EventEmitter();
    const ran: string[] = [];
    removeOnClose(child, [() => ran.push("claude-json"), () => ran.push("plugin-ledger")]);
    assert.deepEqual(ran, []);
    child.emit("exit", 0);
    assert.deepEqual(ran, []);
    child.emit("close", 0);
    assert.deepEqual(ran, ["claude-json", "plugin-ledger"]);
  });

  it("keeps two containers' cleanups apart", () => {
    const first = new EventEmitter();
    const second = new EventEmitter();
    const ran: string[] = [];
    removeOnClose(first, [() => ran.push("first")]);
    removeOnClose(second, [() => ran.push("second")]);
    second.emit("close", 0);
    assert.deepEqual(ran, ["second"]);
    first.emit("close", 0);
    assert.deepEqual(ran, ["second", "first"]);
  });

  it("runs them once even if close fires twice", () => {
    const child = new EventEmitter();
    const ran: string[] = [];
    removeOnClose(child, [() => ran.push("claude-json")]);
    child.emit("close", 0);
    child.emit("close", 0);
    assert.deepEqual(ran, ["claude-json"]);
  });
});

describe("prepareSandboxClaudeConfig — the shared temp dir", () => {
  // Another user on the host spawns into the same temp dir; a private parent
  // made by the first user would lock every other user out (#3865 review).
  it("stages each spawn directly under the root and leaves the root as it was", posixOnly, () => {
    const paths = freshHome();
    const rootMode = statSync(paths.stagingRoot).mode & PERMISSION_BITS;
    const { stagingDir } = prepareSandboxClaudeConfig(WORKSPACE, paths);
    assert.equal(path.dirname(stagingDir), paths.stagingRoot);
    assert.equal(statSync(paths.stagingRoot).mode & PERMISSION_BITS, rootMode);
    assert.equal(statSync(stagingDir).mode & PERMISSION_BITS, OWNER_ONLY_DIR_MODE);
  });
});

describe("prepareSandboxClaudeConfig — a config the sandbox could write", () => {
  it("refuses a workspace that contains the host config, before creating anything", () => {
    const paths = freshHome();
    const home = path.dirname(paths.hostConfigDir);
    assert.throws(() => prepareSandboxClaudeConfig(home, paths), /overlaps/);
    assert.equal(existsSync(paths.sandboxConfigDir), false);
    assert.deepEqual(readdirSync(paths.stagingRoot), []);
  });

  it("refuses a sandbox dir inside the host config", () => {
    const paths = freshHome();
    assert.throws(() => prepareSandboxClaudeConfig(WORKSPACE, { ...paths, sandboxConfigDir: path.join(paths.hostConfigDir, "sandbox") }), /overlaps/);
    assert.equal(existsSync(path.join(paths.hostConfigDir, "sandbox")), false);
  });

  it("reports which shared entries are overlaid as directories", () => {
    const paths = freshHome();
    assert.deepEqual(prepareSandboxClaudeConfig(WORKSPACE, paths).sharedDirectories, ["plugins"]);
  });
});

describe("sandboxConfigRefusal — a missing leaf under a link", () => {
  it("finds a sandbox dir that would be created inside the host config", posixOnly, () => {
    const paths = freshHome();
    const link = path.join(path.dirname(paths.hostConfigDir), "elsewhere");
    symlinkSync(paths.hostConfigDir, link);
    const reason = sandboxConfigRefusal(WORKSPACE, { ...paths, sandboxConfigDir: path.join(link, "not-yet", "sandbox") });
    assert.match(reason ?? "", /overlaps/);
  });

  it("is null for the layout the sandbox normally runs with", () => {
    assert.equal(sandboxConfigRefusal(WORKSPACE, freshHome()), null);
  });
});

describe("assertMountBoundary — the finished docker argv", () => {
  const IMAGE = "image";
  const argv = (...binds: string[]): string[] => [...binds.flatMap((bind) => ["-v", bind]), IMAGE, "claude"];

  it("lets the ordinary binds through", () => {
    const paths = freshHome();
    const args = argv(
      `${WORKSPACE}:/home/node/workspace`,
      `${paths.sandboxConfigDir}:/home/node/.claude`,
      `${path.join(paths.hostConfigDir, "settings.json")}:/home/node/.claude/settings.json:ro`,
    );
    assert.doesNotThrow(() => assertMountBoundary(args, IMAGE, paths));
  });

  it("refuses a workspace folder linked into the host config", posixOnly, () => {
    const paths = freshHome();
    const workspace = mkdtempSync(path.join(root, "ws-"));
    mkdirSync(path.join(paths.hostConfigDir, "hooks"));
    symlinkSync(path.join(paths.hostConfigDir, "hooks"), path.join(workspace, "themes"));
    const args = argv(`${path.join(workspace, "themes")}:/home/node/workspace/themes`);
    assert.throws(() => assertMountBoundary(args, IMAGE, paths), /writable and overlaps/);
    assert.doesNotThrow(() => assertMountBoundary(argv(`${path.join(workspace, "themes")}:/x:ro`), IMAGE, paths));
  });

  it("refuses a read-only tree holding the login, also where the login file links to", posixOnly, () => {
    const paths = freshHome();
    assert.throws(() => assertMountBoundary(argv(`${paths.hostConfigDir}:/x:ro`), IMAGE, paths), /holds the host's Claude login/);
    const vault = mkdtempSync(path.join(root, "vault-"));
    const loginFile = path.join(paths.hostConfigDir, ".credentials.json");
    rmSync(loginFile);
    writeFileSync(path.join(vault, "login.json"), "{}");
    symlinkSync(path.join(vault, "login.json"), loginFile);
    assert.throws(() => assertMountBoundary(argv(`${vault}:/ref:ro`), IMAGE, paths), /holds the host's Claude login/);
  });
});

describe("the host config the sandbox must not write — beyond the config dir", () => {
  it("covers where a top-level entry links to, such as settings kept in a workspace checkout", posixOnly, () => {
    const paths = freshHome();
    const workspace = mkdtempSync(path.join(root, "ws-"));
    writeFileSync(path.join(workspace, "settings.json"), "{}");
    rmSync(path.join(paths.hostConfigDir, "settings.json"));
    symlinkSync(path.join(workspace, "settings.json"), path.join(paths.hostConfigDir, "settings.json"));
    assert.match(sandboxConfigRefusal(workspace, paths) ?? "", /overlaps/);
    const IMAGE = "image";
    assert.throws(() => assertMountBoundary(["-v", `${workspace}:/home/node/workspace`, IMAGE], IMAGE, paths), /writable and overlaps/);
  });

  it("covers the CLI's own .claude.json when CLAUDE_CONFIG_JSON points elsewhere", () => {
    const paths = freshHome();
    const workspace = mkdtempSync(path.join(root, "ws-"));
    writeFileSync(path.join(workspace, ".claude.json"), CLAUDE_JSON);
    assert.equal(sandboxConfigRefusal(workspace, paths), null);
    assert.match(sandboxConfigRefusal(workspace, { ...paths, cliClaudeJson: path.join(workspace, ".claude.json") }) ?? "", /overlaps/);
  });
});

describe("the host login reaching the sandbox by another name", () => {
  it("refuses a .claude.json that is the login file, and leaves no copy", posixOnly, () => {
    const paths = freshHome();
    const loginFile = path.join(paths.hostConfigDir, ".credentials.json");
    const alias = path.join(path.dirname(paths.hostConfigDir), "json-alias");
    symlinkSync(loginFile, alias);
    [loginFile, alias].forEach((hostClaudeJson) =>
      assert.throws(() => prepareSandboxClaudeConfig(WORKSPACE, { ...paths, hostClaudeJson }), /is the host's Claude login/),
    );
    assert.deepEqual(readdirSync(paths.stagingRoot), []);
  });

  it("refuses a login with a second hard link", posixOnly, () => {
    const paths = freshHome();
    const IMAGE = "image";
    assert.doesNotThrow(() => assertMountBoundary([IMAGE], IMAGE, paths));
    linkSync(path.join(paths.hostConfigDir, ".credentials.json"), path.join(mkdtempSync(path.join(root, "ws-")), "copy"));
    assert.throws(() => assertMountBoundary([IMAGE], IMAGE, paths), /another hard link/);
  });
});

describe("the host config the sandbox must not write — links and listing", () => {
  const IMAGE = "image";

  it("covers a settings link whose target does not exist yet", posixOnly, () => {
    const paths = freshHome();
    const workspace = mkdtempSync(path.join(root, "ws-"));
    rmSync(path.join(paths.hostConfigDir, "settings.json"));
    symlinkSync(path.join(workspace, "dotfiles", "settings.json"), path.join(paths.hostConfigDir, "settings.json"));
    assert.match(sandboxConfigRefusal(workspace, paths) ?? "", /overlaps/);
    assert.throws(() => assertMountBoundary(["-v", `${workspace}:/home/node/workspace`, IMAGE], IMAGE, paths), /writable and overlaps/);
  });

  it("follows a relative settings link from the folder it is really in", posixOnly, () => {
    const paths = freshHome();
    const home = path.dirname(paths.hostConfigDir);
    const realDir = path.join(home, "dotfiles", "claude");
    mkdirSync(realDir, { recursive: true });
    rmSync(paths.hostConfigDir, { recursive: true });
    symlinkSync(realDir, paths.hostConfigDir);
    symlinkSync(path.join("..", "shared", "settings.json"), path.join(realDir, "settings.json"));
    assert.match(sandboxConfigRefusal(path.join(home, "dotfiles", "shared"), paths) ?? "", /overlaps/);
    assert.equal(sandboxConfigRefusal(path.join(home, "shared"), paths), null);
  });

  it("applies a `..` in a settings link after following the folder before it", posixOnly, () => {
    const paths = freshHome();
    const home = path.dirname(paths.hostConfigDir);
    mkdirSync(path.join(home, "dotfiles", "inner"), { recursive: true });
    symlinkSync(path.join("dotfiles", "inner"), path.join(home, "current"));
    rmSync(path.join(paths.hostConfigDir, "settings.json"));
    symlinkSync("../current/../projects/settings.json", path.join(paths.hostConfigDir, "settings.json"));
    assert.match(sandboxConfigRefusal(path.join(home, "dotfiles", "projects"), paths) ?? "", /overlaps/);
    assert.equal(sandboxConfigRefusal(path.join(home, "projects"), paths), null);
  });

  it("refuses a config dir it cannot list", { skip: process.platform === "win32" || process.getuid?.() === 0 }, () => {
    const paths = freshHome();
    chmodSync(paths.hostConfigDir, 0o311);
    try {
      assert.match(sandboxConfigRefusal(WORKSPACE, paths) ?? "", /could not be checked/);
    } finally {
      chmodSync(paths.hostConfigDir, OWNER_ONLY_DIR_MODE);
    }
  });

  it("refuses a shared settings file with a second hard link", posixOnly, () => {
    const paths = freshHome();
    assert.equal(sandboxConfigRefusal(WORKSPACE, paths), null);
    linkSync(path.join(paths.hostConfigDir, "settings.json"), path.join(mkdtempSync(path.join(root, "ws-")), "settings.json"));
    assert.match(sandboxConfigRefusal(WORKSPACE, paths) ?? "", /another hard link/);
    assert.throws(() => assertMountBoundary([IMAGE], IMAGE, paths), /another hard link/);
  });
});
