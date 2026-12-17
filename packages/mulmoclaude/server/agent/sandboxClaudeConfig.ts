// The fs half of the sandbox's Claude config (#3865); what it mounts is
// decided in `sandboxClaudeConfigPlan.ts`.

import { chmodSync, closeSync, copyFileSync, lstatSync, mkdirSync, openSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { claudeConfigDir, claudeConfigJson } from "../utils/claudeConfigPath.js";
import { log } from "../system/logger/index.js";
import { errorMessage } from "../utils/errors.js";
import type { DockerMountSpec } from "./dockerMount.js";
import { SHARED_CLAUDE_ENTRIES, sandboxClaudeConfigMounts, sharedEntriesToMount, type HostConfigEntry, type HostEntryKind } from "./sandboxClaudeConfigPlan.js";

const OWNER_ONLY_DIR_MODE = 0o700;
const OWNER_ONLY_FILE_MODE = 0o600;
const CLAUDE_JSON_COPY = ".claude.json";

/** The sandbox's own Claude config dir. Under `~/.mulmoclaude`, which is never
 *  mountable as a reference dir, so nothing else exposes it to the sandbox. */
export function sandboxClaudeConfigDir(home: string = homedir()): string {
  return path.join(home, ".mulmoclaude", "sandbox-claude");
}

export interface SandboxClaudeConfigPaths {
  hostConfigDir: string;
  hostClaudeJson: string;
  sandboxConfigDir: string;
  /** Where each spawn's `.claude.json` copy is staged. */
  stagingRoot: string;
}

export interface PreparedSandboxClaudeConfig {
  mounts: DockerMountSpec[];
  /** Remove once the container has exited: it bind-mounts the copy. */
  stagingDir: string;
}

/** The paths for this host. The host side follows `CLAUDE_CONFIG_DIR` /
 *  `CLAUDE_CONFIG_JSON`; the sandbox's own dir does not. */
export function sandboxClaudeConfigPaths(home?: string): SandboxClaudeConfigPaths {
  return {
    hostConfigDir: claudeConfigDir(home),
    hostClaudeJson: claudeConfigJson(home),
    sandboxConfigDir: sandboxClaudeConfigDir(home),
    stagingRoot: path.join(tmpdir(), "mulmoclaude-sandbox-claude-json"),
  };
}

function entryKind(entryPath: string): HostEntryKind | null {
  try {
    const stats = lstatSync(entryPath);
    if (stats.isFile()) return "file";
    return stats.isDirectory() ? "directory" : "other";
  } catch {
    return null;
  }
}

function hostEntries(hostConfigDir: string): HostConfigEntry[] {
  return SHARED_CLAUDE_ENTRIES.flatMap((name) => {
    const kind = entryKind(path.join(hostConfigDir, name));
    return kind === null ? [] : [{ name, kind }];
  });
}

// Docker needs each overlay's target to exist, and would otherwise create it
// itself (as root on Linux). The sandbox can replace one between runs, so a
// target of the wrong kind is recreated rather than trusted.
function ensureOverlayTarget(sandboxConfigDir: string, { name, kind }: HostConfigEntry): void {
  const target = path.join(sandboxConfigDir, name);
  if (entryKind(target) === kind) return;
  rmSync(target, { recursive: true, force: true });
  if (kind === "directory") mkdirSync(target);
  else closeSync(openSync(target, "wx", OWNER_ONLY_FILE_MODE));
}

function stageClaudeJson(hostClaudeJson: string, stagingDir: string): string {
  mkdirSync(stagingDir, { recursive: true, mode: OWNER_ONLY_DIR_MODE });
  const copy = path.join(stagingDir, CLAUDE_JSON_COPY);
  copyFileSync(hostClaudeJson, copy);
  chmodSync(copy, OWNER_ONLY_FILE_MODE);
  return copy;
}

/** Make the sandbox's config dir ready for one spawn and return its mounts.
 *  Throws when it cannot: a sandbox started without them would have no config. */
export function prepareSandboxClaudeConfig(paths: SandboxClaudeConfigPaths = sandboxClaudeConfigPaths()): PreparedSandboxClaudeConfig {
  mkdirSync(paths.sandboxConfigDir, { recursive: true, mode: OWNER_ONLY_DIR_MODE });
  const entries = hostEntries(paths.hostConfigDir);
  sharedEntriesToMount(entries).forEach((entry) => ensureOverlayTarget(paths.sandboxConfigDir, entry));
  const stagingDir = path.join(paths.stagingRoot, randomUUID());
  try {
    const claudeJsonCopy = stageClaudeJson(paths.hostClaudeJson, stagingDir);
    const mounts = sandboxClaudeConfigMounts({
      hostConfigDir: paths.hostConfigDir,
      sandboxConfigDir: paths.sandboxConfigDir,
      hostEntries: entries,
      claudeJsonCopy,
    });
    return { mounts, stagingDir };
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
