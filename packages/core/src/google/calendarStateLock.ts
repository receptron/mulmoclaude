// Cross-process exclusion for the calendar state files (#2679).
//
// `.sync-state.json` and `.push-state.json` are both read-modify-write over a
// whole file. Inside one process a write queue orders that; between processes
// nothing did, so two hosts sharing a workspace could each read the same
// snapshot and the later write would drop the earlier one's entry. The lock
// itself is `withFileLock`; this names it for the calendar and logs as google.
import { isWorkspaceEscapeError, workspaceEntryPath } from "../files/workspaceBoundary.js";
import { fileLockPath, liveLockClock, withFileLock, type LockClock } from "../utils/fileLock.js";
import { log } from "./host.js";

// Kept exported from here: `@mulmoclaude/core/google` has published these names.
export { liveLockClock, type LockClock };

/** Run `mutate` with no other process mutating the same calendar state file. */
export async function withCalendarStateLock<T>(lockPath: string, mutate: () => Promise<T>, clock: LockClock = liveLockClock): Promise<T> {
  return withFileLock(lockPath, mutate, {
    label: "calendar state",
    warn: (message, data) => log.warn("google", message, data),
    clock,
    resolve: workspaceEntryPath,
    isFatal: isWorkspaceEscapeError,
  });
}

/** `<state file>.lock`, so each state file is serialised on its own. */
export const stateLockPath = fileLockPath;
