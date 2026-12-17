// The fs half of the sandbox's Claude config (#3865); what it mounts is
// decided in `sandboxClaudeConfigPlan.ts`.

import { chmodSync, closeSync, copyFileSync, lstatSync, mkdirSync, mkdtempSync, openSync, realpathSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import type { EventEmitter } from "node:events";
import { claudeConfigDir, claudeConfigJson } from "../utils/claudeConfigPath.js";
import { log } from "../system/logger/index.js";
import { errorMessage } from "../utils/errors.js";
import { isErrorWithCode } from "../utils/types.js";
import type { DockerMountSpec } from "./dockerMount.js";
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

function stageClaudeJson(hostClaudeJson: string, stagingDir: string): string {
  const copy = path.join(stagingDir, CLAUDE_JSON_COPY);
  copyFileSync(hostClaudeJson, copy);
  chmodSync(copy, OWNER_ONLY_FILE_MODE);
  return copy;
}

const realOrAsIs = (hostPath: string): string => {
  try {
    return realpathSync.native(hostPath);
  } catch {
    return hostPath;
  }
};

// Before anything is created: a sandbox dir inside the host config would be created there.
function refuseOverlap(paths: SandboxClaudeConfigPaths, workspacePath: string): void {
  const spell = (hostPath: string): string[] => [...new Set([hostPath, realOrAsIs(hostPath)])];
  const overlap = hostConfigOverlap([paths.hostConfigDir, paths.hostClaudeJson].flatMap(spell), [workspacePath, paths.sandboxConfigDir].flatMap(spell));
  if (overlap !== null) {
    throw new Error(`the Claude config ${overlap.config} overlaps ${overlap.writable}, which the sandbox can write; move one of them`);
  }
}

/** Make the sandbox's config dir ready for one spawn and return its mounts.
 *  Throws when it cannot: a sandbox started without them would have no config. */
export function prepareSandboxClaudeConfig(workspacePath: string, paths: SandboxClaudeConfigPaths = sandboxClaudeConfigPaths()): PreparedSandboxClaudeConfig {
  refuseOverlap(paths, workspacePath);
  mkdirSync(paths.sandboxConfigDir, { recursive: true, mode: OWNER_ONLY_DIR_MODE });
  const entries = hostEntries(paths.hostConfigDir);
  sharedEntriesToMount(entries).forEach((entry) => ensureOverlayTarget(paths.sandboxConfigDir, entry));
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
