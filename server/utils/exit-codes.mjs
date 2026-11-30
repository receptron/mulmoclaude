// Exit codes shared by the backend and the processes that supervise it
// (`scripts/dev-server.mjs`). Plain `.mjs` so the supervisor, which runs
// without tsx, can import the same constant the server exits with.

// sysexits.h EX_CONFIG: the backend cannot start until the user fixes its
// setup (e.g. logs in again). Restarting would only repeat the failure, and
// for credentials each repeat can spend a billed Claude session.
export const EXIT_CODE_NEEDS_USER_ACTION = 78;

// Shell convention for a child killed by a signal: 128 + the signal number.
const SIGNALED_EXIT_BASE = 128;
const UNKNOWN_FAILURE = 1;

/**
 * The status to exit with after a child exits with `code` or dies from
 * `signal`, so a supervisor sees 137 for SIGKILL rather than a bare failure.
 * `signalNumbers` is `os.constants.signals`, injected to keep this pure.
 */
export function exitCodeOf(code, signal, signalNumbers) {
  if (typeof code === "number") return code;
  const signalNumber = signal ? signalNumbers[signal] : undefined;
  return typeof signalNumber === "number" ? SIGNALED_EXIT_BASE + signalNumber : UNKNOWN_FAILURE;
}
