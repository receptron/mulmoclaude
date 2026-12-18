// With CLAUDE_CONFIG_DIR naming another profile, the default profile's login is
// still a login the sandbox must not see (#3884). The profile is read once, when
// the env module loads, so each case runs the production defaults in a fresh process.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, linkSync, mkdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isRecord } from "../../server/utils/types.js";
import { makeUnblockedTempDir } from "../helpers/tempDir.js";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const serverUrl = (...segments: string[]): string => JSON.stringify(pathToFileURL(path.join(packageRoot, "server", ...segments)).href);
const TSX_LOADER_URL = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
const OWNER_ONLY_DIR_MODE = 0o700;
const posixOnly = { skip: process.platform === "win32" };

interface Host {
  home: string;
  profile: string;
  defaultDir: string;
  defaultLogin: string;
}

function makeHost(): Host {
  const home = realpathSync(makeUnblockedTempDir("default-login-"));
  const profile = path.join(home, "work-profile");
  const defaultDir = path.join(home, ".claude");
  const defaultLogin = path.join(defaultDir, ".credentials.json");
  [profile, path.join(defaultDir, "plugins")].forEach((dir) => mkdirSync(dir, { recursive: true }));
  writeFileSync(path.join(profile, ".claude.json"), "{}");
  writeFileSync(defaultLogin, '{"dummy":true}');
  return { home, profile, defaultDir, defaultLogin };
}

interface Verdict {
  referenceDir: string;
  pluginMounts: number;
  bindRefusal: string;
  configRefusal: string;
}

const isVerdict = (value: unknown): value is Verdict =>
  isRecord(value) &&
  typeof value.referenceDir === "string" &&
  typeof value.pluginMounts === "number" &&
  typeof value.bindRefusal === "string" &&
  typeof value.configRefusal === "string";

const probeScript = (target: string, profile: string, workspace: string): string => `
  const { resolveReferenceDir } = await import(${serverUrl("workspace", "reference-dirs.ts")});
  const { externalPluginMounts } = await import(${serverUrl("agent", "pluginLedgerMount.ts")});
  const { assertMountBoundary, sandboxConfigRefusal } = await import(${serverUrl("agent", "sandboxClaudeConfig.ts")});
  const target = ${JSON.stringify(target)};
  const refusalOf = (check) => { try { check(); return ""; } catch (error) { return error.message; } };
  const view = { hostConfigDir: ${JSON.stringify(profile)}, sharedDirectories: [] };
  const verdict = {
    referenceDir: resolveReferenceDir(target).kind,
    pluginMounts: externalPluginMounts([target], view, ${JSON.stringify(path.sep)}, process.platform).mounts.length,
    bindRefusal: refusalOf(() => assertMountBoundary(["-v", target + ":/ref:ro", "image"], "image")),
    configRefusal: sandboxConfigRefusal(${JSON.stringify(workspace)}) ?? "",
  };
  process.stdout.write("\\n" + JSON.stringify(verdict));
`;

function judge(host: Host, target: string, extraEnv: Record<string, string> = {}): Verdict {
  const inherited = { ...process.env };
  delete inherited.CLAUDE_CONFIG_JSON;
  const script = probeScript(target, host.profile, path.join(host.home, "workspace"));
  const stdout = execFileSync(process.execPath, ["--import", TSX_LOADER_URL, "--input-type=module", "-e", script], {
    cwd: packageRoot,
    env: { ...inherited, HOME: host.home, USERPROFILE: host.home, CLAUDE_CONFIG_DIR: host.profile, LOG_FILE_ENABLED: "false", ...extraEnv },
    encoding: "utf-8",
  });
  const parsed: unknown = JSON.parse(stdout.slice(stdout.lastIndexOf("\n") + 1));
  assert.ok(isVerdict(parsed), `child returned a malformed payload: ${stdout}`);
  return parsed;
}

function assertEveryMountRefused(verdict: Verdict): void {
  assert.equal(verdict.referenceDir, "blocked");
  assert.equal(verdict.pluginMounts, 0);
  assert.match(verdict.bindRefusal, /holds the host's Claude login/);
}

describe("the default profile's login under a custom CLAUDE_CONFIG_DIR", () => {
  it("is kept out of reference directories, plugin trees and the final bind check", () => {
    const host = makeHost();
    const verdict = judge(host, host.defaultDir);
    assertEveryMountRefused(verdict);
    assert.equal(verdict.configRefusal, "");
  });

  it("is protected where a link at the login file leads", posixOnly, () => {
    const host = makeHost();
    const vault = path.join(host.home, "vault");
    mkdirSync(vault);
    renameSync(host.defaultLogin, path.join(vault, "login.json"));
    symlinkSync(path.join(vault, "login.json"), host.defaultLogin);
    assertEveryMountRefused(judge(host, vault));
  });

  // Whatever mounts that place could receive the login the moment it is written.
  it("is protected where a link at the file leads before the login exists", posixOnly, () => {
    const host = makeHost();
    const vault = path.join(host.home, "vault");
    mkdirSync(vault);
    rmSync(host.defaultLogin);
    symlinkSync(path.join(vault, "login.json"), host.defaultLogin);
    assertEveryMountRefused(judge(host, vault));
  });

  it("is protected where a link at ~/.claude leads before that exists", posixOnly, () => {
    const host = makeHost();
    const vault = path.join(host.home, "vault");
    mkdirSync(vault);
    rmSync(host.defaultDir, { recursive: true });
    symlinkSync(path.join(vault, "not-yet"), host.defaultDir);
    assertEveryMountRefused(judge(host, vault));
  });

  it("follows a relative link from the folder it is really in", posixOnly, () => {
    const host = makeHost();
    const realDir = path.join(host.home, "dotfiles", "claude");
    const target = path.join(host.home, "dotfiles", "vault");
    const unrelated = path.join(host.home, "vault");
    rmSync(host.defaultDir, { recursive: true });
    [realDir, target, unrelated].forEach((dir) => mkdirSync(dir, { recursive: true }));
    symlinkSync(realDir, host.defaultDir);
    symlinkSync(path.join("..", "vault", "login.json"), path.join(realDir, ".credentials.json"));
    assertEveryMountRefused(judge(host, target));
    assert.deepEqual(judge(host, unrelated), { referenceDir: "ok", pluginMounts: 1, bindRefusal: "", configRefusal: "" });
  });

  it("applies a `..` in a link after following the folder before it", posixOnly, () => {
    const host = makeHost();
    const target = path.join(host.home, "dotfiles", "projects");
    const unrelated = path.join(host.home, "projects");
    [path.join(host.home, "dotfiles", "inner"), target, unrelated].forEach((dir) => mkdirSync(dir, { recursive: true }));
    symlinkSync(path.join("dotfiles", "inner"), path.join(host.home, "current"));
    rmSync(host.defaultLogin);
    symlinkSync("../current/../projects/login.json", host.defaultLogin);
    assertEveryMountRefused(judge(host, target));
    assert.deepEqual(judge(host, unrelated), { referenceDir: "ok", pluginMounts: 1, bindRefusal: "", configRefusal: "" });
  });

  it("leaves the custom profile's own login protected", () => {
    const host = makeHost();
    assertEveryMountRefused(judge(host, host.profile));
  });

  it("still allows a folder beside the login", () => {
    const host = makeHost();
    assert.deepEqual(judge(host, path.join(host.defaultDir, "plugins")), { referenceDir: "ok", pluginMounts: 1, bindRefusal: "", configRefusal: "" });
  });

  it("does not stop the profile when ~/.claude is missing or is a file", () => {
    const host = makeHost();
    const folder = path.join(host.home, "notes");
    mkdirSync(folder);
    const allowed = { referenceDir: "ok", pluginMounts: 1, bindRefusal: "", configRefusal: "" };
    rmSync(host.defaultDir, { recursive: true });
    assert.deepEqual(judge(host, folder), allowed);
    writeFileSync(host.defaultDir, "");
    assert.deepEqual(judge(host, folder), allowed);
  });

  // Root reads through any mode, so the case cannot be set up there.
  it("stops the sandbox when the default login cannot be checked", { skip: process.platform === "win32" || process.getuid?.() === 0 }, () => {
    const host = makeHost();
    chmodSync(host.defaultDir, 0);
    try {
      assert.match(judge(host, host.profile).configRefusal, /could not be checked \(EACCES/);
    } finally {
      chmodSync(host.defaultDir, OWNER_ONLY_DIR_MODE);
    }
  });

  it("is refused as CLAUDE_CONFIG_JSON", () => {
    const host = makeHost();
    const verdict = judge(host, path.join(host.defaultDir, "plugins"), { CLAUDE_CONFIG_JSON: host.defaultLogin });
    assert.match(verdict.configRefusal, /is the host's Claude login/);
    assert.match(verdict.bindRefusal, /is the host's Claude login/);
  });

  it("is refused with a second hard link", posixOnly, () => {
    const host = makeHost();
    linkSync(host.defaultLogin, path.join(host.home, "copy.json"));
    const verdict = judge(host, path.join(host.defaultDir, "plugins"));
    assert.match(verdict.configRefusal, /another hard link/);
    assert.match(verdict.bindRefusal, /another hard link/);
  });
});
