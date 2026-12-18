// The one check over every bind mount the sandbox is started with (#3865):
// each source is judged as it really is, whichever code put it in the argv.

import { isWithinRoot } from "@mulmoclaude/core/files";

export interface BindMount {
  source: string;
  readOnly: boolean;
}

export interface MountBoundary {
  /** Every spelling of the host's Claude login files. */
  login: readonly string[];
  /** Every spelling of the host's Claude config dir and `.claude.json`. */
  hostConfig: readonly string[];
}

export interface MountBoundaryViolation {
  source: string;
  reason: string;
}

const overlaps = (left: string, right: string, sep: string): boolean => isWithinRoot(left, right, sep) || isWithinRoot(right, left, sep);

function violationOf(mount: BindMount, boundary: MountBoundary, spellings: readonly string[], sep: string): MountBoundaryViolation | null {
  if (spellings.some((source) => boundary.login.some((login) => isWithinRoot(source, login, sep)))) {
    return { source: mount.source, reason: "holds the host's Claude login" };
  }
  if (!mount.readOnly && spellings.some((source) => boundary.hostConfig.some((config) => overlaps(source, config, sep)))) {
    return { source: mount.source, reason: "is writable and overlaps the host's Claude config" };
  }
  return null;
}

/** The first mount that would hand the sandbox the host's login, or let it write
 *  the host's Claude config; null when there is none. `spellingsOf` gives a
 *  source as given and as it really is. */
export function mountBoundaryViolation(
  mounts: readonly BindMount[],
  boundary: MountBoundary,
  spellingsOf: (source: string) => readonly string[],
  sep: string,
): MountBoundaryViolation | null {
  return mounts.reduce<MountBoundaryViolation | null>((found, mount) => found ?? violationOf(mount, boundary, spellingsOf(mount.source), sep), null);
}
