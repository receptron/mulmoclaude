// Host files that code in the sandbox must not reach through the server either:
// the ones its mounts already keep from it.

import { statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { isWithinRoot } from "@mulmoclaude/core/files";
import { loginFileSpellings } from "../utils/hostPathSpellings.js";
import { HOME_RELATIVE_BLOCKED } from "../utils/sensitiveMountPaths.js";
import { hostConfigSpellings, sandboxClaudeConfigPaths, type SandboxClaudeConfigPaths } from "./sandboxClaudeConfig.js";

function protectedPaths(home: string, config: SandboxClaudeConfigPaths): string[] {
  const credentialDirs = HOME_RELATIVE_BLOCKED.map((name) => path.join(home, name));
  const profileDirs = config.loginFiles.map((login) => path.dirname(login));
  // The default profile's file stays private when CLAUDE_CONFIG_DIR or CLAUDE_CONFIG_JSON names another.
  return [
    ...new Set([
      path.join(home, ".claude.json"),
      ...credentialDirs,
      ...profileDirs,
      ...config.loginFiles.flatMap(loginFileSpellings),
      ...hostConfigSpellings(config),
    ]),
  ];
}

function identityOf(absPath: string): string | null {
  const stats = statSync(absPath, { bigint: true, throwIfNoEntry: false });
  return stats === undefined || stats.ino === 0n ? null : `${stats.dev}:${stats.ino}`;
}

function withAncestors(absPath: string): string[] {
  const parent = path.dirname(absPath);
  return parent === absPath ? [absPath] : [absPath, ...withAncestors(parent)];
}

/** Whether `target` is, or is inside, a credential folder or the host's Claude config.
 *  Compared as files on disk as well as by name: one file can have many spellings.
 *  `target` is a realpath. Throws when the config cannot be examined. */
export function isProtectedHostFile(target: string, home: string = homedir(), config: SandboxClaudeConfigPaths = sandboxClaudeConfigPaths()): boolean {
  const guarded = protectedPaths(home, config);
  if (guarded.some((entry) => isWithinRoot(entry, target))) return true;
  const targetIdentities = new Set(withAncestors(target).map(identityOf));
  return guarded.map(identityOf).some((identity) => identity !== null && targetIdentities.has(identity));
}
