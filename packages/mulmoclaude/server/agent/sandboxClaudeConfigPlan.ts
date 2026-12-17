// What the Docker sandbox sees as its Claude Code config (#3865). Pure; the fs
// half is `sandboxClaudeConfig.ts`.
//
// The sandbox writes only into a config directory of its own, which the host's
// Claude Code never reads. From the host's config it sees, read-only, the
// entries listed here and nothing else: anything it could write there, the
// host's Claude Code might later run as the user. Its login is an access token
// in its environment, so it holds no refresh token and no credentials file.

import path from "node:path";
import type { DockerMountSpec } from "./dockerMount.js";
import { CONTAINER_CLAUDE_CONFIG_DIR } from "./pluginLedgerPaths.js";

export const CONTAINER_CLAUDE_JSON = "/home/node/.claude.json";

/** Host config entries the sandbox may read. */
export const SHARED_CLAUDE_ENTRIES = ["settings.json", "CLAUDE.md", "plugins", "skills", "commands", "agents", "hooks", "output-styles"] as const;

export type HostEntryKind = "file" | "directory" | "other";

export interface HostConfigEntry {
  name: string;
  kind: HostEntryKind;
}

export interface SandboxClaudeConfigInput {
  /** The host's Claude config dir (`claudeConfigDir()`). */
  hostConfigDir: string;
  /** The sandbox's own config dir, writable from the container. */
  sandboxConfigDir: string;
  /** What the host config dir holds, by name. */
  hostEntries: readonly HostConfigEntry[];
  /** This spawn's copy of the host's `.claude.json`. */
  claudeJsonCopy: string;
}

const SHARED: ReadonlySet<string> = new Set(SHARED_CLAUDE_ENTRIES);

/** Shared entries to overlay: a regular file or directory only. A symlink would
 *  mount whatever it points at. */
export function sharedEntriesToMount(hostEntries: readonly HostConfigEntry[]): HostConfigEntry[] {
  return hostEntries.filter(({ name, kind }) => SHARED.has(name) && (kind === "file" || kind === "directory"));
}

/** The mounts: the sandbox's own dir, what is layered over it, and `.claude.json`. */
export function sandboxClaudeConfigMounts(input: SandboxClaudeConfigInput): DockerMountSpec[] {
  const shared = sharedEntriesToMount(input.hostEntries).map(({ name }) => ({
    hostPath: path.join(input.hostConfigDir, name),
    containerPath: path.posix.join(CONTAINER_CLAUDE_CONFIG_DIR, name),
    readOnly: true,
  }));
  return [
    { hostPath: input.sandboxConfigDir, containerPath: CONTAINER_CLAUDE_CONFIG_DIR, readOnly: false },
    ...shared,
    { hostPath: input.claudeJsonCopy, containerPath: CONTAINER_CLAUDE_JSON, readOnly: false },
  ];
}
