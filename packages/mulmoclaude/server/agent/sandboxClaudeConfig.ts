// The fs half of the sandbox's Claude config (#3865); what it mounts is
// decided in `sandboxClaudeConfigPlan.ts`.

import { chmodSync, closeSync, copyFileSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readlinkSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import type { EventEmitter } from "node:events";
import { claudeCliConfigJson, claudeConfigDir, claudeConfigJson, claudeLoginFiles } from "../utils/claudeConfigPath.js";
import { log } from "../system/logger/index.js";
import { errorMessage } from "../utils/errors.js";
import { isErrorWithCode } from "../utils/types.js";
import type { DockerMountSpec } from "./dockerMount.js";
import { hostPathSpellings, loginFileSpellings } from "../utils/hostPathSpellings.js";
import { mountBoundaryViolation } from "./sandboxMountBoundary.js";
import { dockerBindMounts } from "./sandboxEnvPlan.js";

import { CLAUDE_OAUTH_TOKEN_ENV, withoutOauthTokenEnv } from "../utils/claudeOauthEnv.js";
import {
  SHARED_CLAUDE_ENTRIES,
  hostConfigOverlap,
  sandboxClaudeConfigMounts,
  sharedEntriesToMount,
  type HostConfigEntry,
  type HostEntryKind,
} from "./sandboxClaudeConfigPlan.js";

const OWNER_ONLY_DIR_MODE = 0o700;
const OWNER_ONLY_FILE_MODE = 0o600;
const CLAUDE_JSON_COPY = ".claude.json";
const STAGING_PREFIX = "mulmoclaude-sandbox-claude-json-";

/** The sandbox's own Claude config dir. Under `~/.mulmoclaude`, which is never
 *  mountable as a reference dir, so nothing else exposes it to the sandbox. */
export function sandboxClaudeConfigDir(home: string = homedir()): string {
  return path.join(home, ".mulmoclaude", "sandbox-claude");
}

export interface SandboxClaudeConfigPaths {
  hostConfigDir: string;
  hostClaudeJson: string;
  /** The JSON the host's CLI itself reads: it does not follow `CLAUDE_CONFIG_JSON`. */
  cliClaudeJson: string;
  /** The configured profile's login file and the default profile's. */
  loginFiles: readonly string[];
  sandboxConfigDir: string;
  /** The shared directory each spawn's own staging dir is created in. Never
   *  created or changed here: on a shared /tmp another user may own it. */
  stagingRoot: string;
}

export interface PreparedSandboxClaudeConfig {
  mounts: DockerMountSpec[];
  /** Remove once the container has exited: it bind-mounts the copy. */
  stagingDir: string;
  /** The shared entries overlaid as directories, for translating plugin paths. */
  sharedDirectories: string[];
}

/** The paths for this host. The host side follows `CLAUDE_CONFIG_DIR` /
 *  `CLAUDE_CONFIG_JSON`; the sandbox's own dir does not. */
export function sandboxClaudeConfigPaths(home?: string): SandboxClaudeConfigPaths {
  return {
    hostConfigDir: claudeConfigDir(home),
    hostClaudeJson: claudeConfigJson(home),
    cliClaudeJson: claudeCliConfigJson(home),
    loginFiles: claudeLoginFiles(home),
    sandboxConfigDir: sandboxClaudeConfigDir(home),
    stagingRoot: tmpdir(),
  };
}

/** Null only when nothing is there: any other failure would silently drop an overlay. */
function entryKind(entryPath: string): HostEntryKind | null {
  try {
    const stats = lstatSync(entryPath);
    if (stats.isFile()) return "file";
    return stats.isDirectory() ? "directory" : "other";
  } catch (error) {
    if (isErrorWithCode(error) && error.code === "ENOENT") return null;
    throw error;
  }
}

const sharedDirectoryNames = (entries: readonly HostConfigEntry[]): string[] =>
  sharedEntriesToMount(entries)
    .filter((entry) => entry.kind === "directory")
    .map((entry) => entry.name);

/** The shared entries overlaid as directories: the only ones a path can be under. */
export function mountedSharedDirectories(hostConfigDir: string): string[] {
  return sharedDirectoryNames(hostEntries(hostConfigDir));
}

function hostEntries(hostConfigDir: string): HostConfigEntry[] {
  return SHARED_CLAUDE_ENTRIES.flatMap((name) => {
    const kind = entryKind(path.join(hostConfigDir, name));
    return kind === null ? [] : [{ name, kind }];
  });
}

// Exclusive and non-following: a link planted at the target is never written through.
function createTarget(target: string, kind: HostEntryKind): void {
  if (kind === "directory") mkdirSync(target);
  else closeSync(openSync(target, "wx", OWNER_ONLY_FILE_MODE));
}

// Docker needs each overlay's target to exist, and would otherwise create it
// itself (as root on Linux). The sandbox can replace one between runs, so a
// target of the wrong kind is recreated rather than trusted. Another server on
// the same home may create it at the same moment; that is fine if the kind is right.
function ensureOverlayTarget(sandboxConfigDir: string, { name, kind }: HostConfigEntry): void {
  const target = path.join(sandboxConfigDir, name);
  const existing = entryKind(target);
  if (existing === kind) return;
  // Only a wrong kind is removed: an absent target may be one another server is creating now.
  if (existing !== null) rmSync(target, { recursive: true, force: true });
  try {
    createTarget(target, kind);
  } catch (error) {
    if (!(isErrorWithCode(error) && error.code === "EEXIST" && entryKind(target) === kind)) throw error;
  }
}

interface FileStats {
  identity: string;
  /** Other names for the same file; a directory's link count counts its children instead. */
  extraLinks: boolean;
}

// Absence is an answer, and nothing can exist under a parent that is not a directory;
// any other failure means the file cannot be vouched for.
function fileStats(file: string): FileStats | null {
  try {
    const stats = statSync(file);
    return { identity: `${stats.dev}:${stats.ino}`, extraLinks: stats.isFile() && stats.nlink > 1 };
  } catch (error) {
    if (isErrorWithCode(error) && (error.code === "ENOENT" || error.code === "ENOTDIR")) return null;
    throw error;
  }
}

function stageClaudeJson(hostClaudeJson: string, stagingDir: string): string {
  const copy = path.join(stagingDir, CLAUDE_JSON_COPY);
  copyFileSync(hostClaudeJson, copy);
  chmodSync(copy, OWNER_ONLY_FILE_MODE);
  return copy;
}

const MAX_LINK_HOPS = 40;

function readLinkOrNull(entry: string): string | null {
  try {
    return readlinkSync(entry);
  } catch (error) {
    if (isErrorWithCode(error) && ["EINVAL", "ENOENT", "ENOTDIR"].includes(error.code)) return null;
    throw error;
  }
}

// Every hop of a link, including a last one that does not exist yet: a dangling
// settings link becomes host settings the moment its target is created.
function linkHops(entry: string, remaining: number = MAX_LINK_HOPS): string[] {
  const target = remaining === 0 ? null : readLinkOrNull(entry);
  if (target === null) return [];
  const next = path.resolve(path.dirname(entry), target);
  return [next, ...linkHops(next, remaining - 1)];
}

// Where each login is or would be written: a dangling link at the file, or at its
// directory, names a place that holds the login as soon as the host logs in.
const loginSpellings = (paths: SandboxClaudeConfigPaths): string[] =>
  paths.loginFiles
    .flatMap((login) => [login, ...linkHops(path.dirname(login)).map((dir) => path.join(dir, path.basename(login)))])
    .flatMap((login) => [login, ...linkHops(login)])
    .flatMap(loginFileSpellings);

// A top-level entry can be a link to somewhere else (a dotfiles checkout); the host
// still loads it, so where it leads is protected like the directory itself.
function hostConfigEntryPaths(hostConfigDir: string): string[] {
  try {
    return readdirSync(hostConfigDir).map((name) => path.join(hostConfigDir, name));
  } catch (error) {
    if (isErrorWithCode(error) && error.code === "ENOENT") return [];
    throw error;
  }
}

const hostConfigSpellings = (paths: SandboxClaudeConfigPaths): string[] =>
  [paths.hostConfigDir, paths.hostClaudeJson, paths.cliClaudeJson, ...hostConfigEntryPaths(paths.hostConfigDir)]
    .flatMap((entry) => [entry, ...linkHops(entry)])
    .flatMap(hostPathSpellings);

// Files whose second hard link would be a writable or readable name no path check knows.
const hardLinkGuarded = (paths: SandboxClaudeConfigPaths): string[] => [
  ...paths.loginFiles,
  paths.hostClaudeJson,
  paths.cliClaudeJson,
  ...SHARED_CLAUDE_ENTRIES.map((name) => path.join(paths.hostConfigDir, name)),
];

function identityRefusal(paths: SandboxClaudeConfigPaths): string | null {
  const claudeJson = fileStats(paths.hostClaudeJson);
  if (claudeJson !== null && paths.loginFiles.some((login) => fileStats(login)?.identity === claudeJson.identity)) {
    return `${paths.hostClaudeJson} is the host's Claude login, not its .claude.json`;
  }
  const linked = hardLinkGuarded(paths).find((file) => fileStats(file)?.extraLinks === true);
  return linked === undefined ? null : `${linked} has another hard link, which a mount could expose; remove the extra link`;
}

function overlapRefusal(workspacePath: string, paths: SandboxClaudeConfigPaths): string | null {
  const overlap = hostConfigOverlap(hostConfigSpellings(paths), [workspacePath, paths.sandboxConfigDir].flatMap(hostPathSpellings));
  return overlap === null ? null : `the Claude config ${overlap.config} overlaps ${overlap.writable}, which the sandbox can write; move one of them`;
}

/** Why the sandbox cannot run with this host config, or null. Side-effect free,
 *  so it runs before the login is renewed as well as when the sandbox starts:
 *  a renewal replaces the login file, which hides a hard link the old one had. */
export function sandboxConfigRefusal(workspacePath: string, paths: SandboxClaudeConfigPaths = sandboxClaudeConfigPaths()): string | null {
  try {
    return overlapRefusal(workspacePath, paths) ?? identityRefusal(paths);
  } catch (error) {
    return `the host's Claude config could not be checked (${errorMessage(error)})`;
  }
}

function refuseConfig(paths: SandboxClaudeConfigPaths, workspacePath: string): void {
  const reason = sandboxConfigRefusal(workspacePath, paths);
  if (reason !== null) throw new Error(`refusing to start the sandbox: ${reason}`);
}

/** Throws when any bind in the finished docker argv would hand the sandbox the
 *  host's login, or let it write the host's Claude config. */
export function assertMountBoundary(dockerArgs: readonly string[], image: string, paths: SandboxClaudeConfigPaths = sandboxClaudeConfigPaths()): void {
  const identity = identityRefusal(paths);
  if (identity !== null) throw new Error(`refusing to start the sandbox: ${identity}`);
  const boundary = { login: loginSpellings(paths), hostConfig: hostConfigSpellings(paths) };
  const violation = mountBoundaryViolation(dockerBindMounts(dockerArgs, image), boundary, hostPathSpellings, path.sep);
  if (violation !== null) throw new Error(`refusing to start the sandbox: the mount source ${violation.source} ${violation.reason}`);
}

/** Make the sandbox's config dir ready for one spawn and return its mounts.
 *  Throws when it cannot: a sandbox started without them would have no config. */
export function prepareSandboxClaudeConfig(workspacePath: string, paths: SandboxClaudeConfigPaths = sandboxClaudeConfigPaths()): PreparedSandboxClaudeConfig {
  refuseConfig(paths, workspacePath);
  mkdirSync(paths.sandboxConfigDir, { recursive: true, mode: OWNER_ONLY_DIR_MODE });
  const entries = hostEntries(paths.hostConfigDir);
  sharedEntriesToMount(entries).forEach((entry) => ensureOverlayTarget(paths.sandboxConfigDir, entry));
  return stageMounts(paths, entries);
}

// The private `.claude.json` copy, and the mounts that use it; the copy is removed when this fails.
function stageMounts(paths: SandboxClaudeConfigPaths, entries: HostConfigEntry[]): PreparedSandboxClaudeConfig {
  // mkdtemp makes it 0700 and unique, directly under the root.
  const stagingDir = mkdtempSync(path.join(paths.stagingRoot, STAGING_PREFIX));
  try {
    const claudeJsonCopy = stageClaudeJson(paths.hostClaudeJson, stagingDir);
    const mounts = sandboxClaudeConfigMounts({
      hostConfigDir: paths.hostConfigDir,
      sandboxConfigDir: paths.sandboxConfigDir,
      hostEntries: entries,
      claudeJsonCopy,
    });
    return { mounts, stagingDir, sharedDirectories: sharedDirectoryNames(entries) };
  } catch (error) {
    removeSandboxClaudeStaging(stagingDir);
    throw error;
  }
}

/** Best-effort: a leftover copy is litter in `tmpdir()`, not a turn failure. */
export function removeSandboxClaudeStaging(stagingDir: string): void {
  try {
    rmSync(stagingDir, { recursive: true, force: true });
  } catch (error) {
    log.warn("sandbox", "could not remove the staged .claude.json copy", { path: stagingDir, error: errorMessage(error) });
  }
}

/** Docker's own environment for a sandbox spawn: the access token is passed by
 *  name in the argv, so docker reads its value from here. Without one, the host's
 *  variables stay as they are, for a `SANDBOX_ENV` that names the variable itself. */
export function dockerSpawnEnv(
  hostEnv: Readonly<Record<string, string | undefined>>,
  oauthToken: string | null,
  platform: typeof process.platform,
): Record<string, string | undefined> {
  return oauthToken === null ? { ...hostEnv } : { ...withoutOauthTokenEnv(hostEnv, platform), [CLAUDE_OAUTH_TOKEN_ENV]: oauthToken };
}

/** Run each cleanup once the container has exited, each on its own. */
export function removeOnClose(proc: Pick<EventEmitter, "once">, cleanups: readonly (() => unknown)[]): void {
  proc.once("close", () => cleanups.forEach((cleanup) => cleanup()));
}
