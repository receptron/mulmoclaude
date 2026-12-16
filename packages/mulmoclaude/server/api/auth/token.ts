// Bearer auth token (#272). One 32-byte hex token per server startup,
// held in memory and mirrored to a 0600 file at
// `WORKSPACE_PATHS.sessionToken`.
//
// **Why file-backed**: the token must travel out-of-process to (a) the
// Vite dev server's `transformIndexHtml` plugin so it can embed the
// token in the HTML Vue receives, and (b) CLI bridges (Phase 2) that
// share the workspace but live in a different process. Memory-only
// would force every reader to go through HTTP, which is the
// chicken-and-egg problem bearer auth is trying to fix.
//
// **Lifecycle**: generate on startup, write atomic, delete on graceful
// shutdown. A stale file after a crash is harmless — the next startup
// generates a fresh in-memory token and overwrites, so a stolen stale
// file value fails 401 against the running server.
//
// **Env override (#316)**: `MULMOCLAUDE_AUTH_TOKEN` (read via `env.ts`)
// pins the token across restarts so long-running bridges don't need a
// relaunch every time the server bounces. The client-side readers
// (`@mulmobridge/client` token.ts, Vite plugin) already honour the same var;
// setting it once on both sides survives restarts.

import { randomBytes } from "crypto";
import { promises, rmSync } from "fs";
import { homedir } from "node:os";
import path from "node:path";
import { writeFileAtomic } from "../../utils/files/index.js";
import { log } from "../../system/logger/index.js";
import { isNonEmptyString } from "../../utils/types.js";
import { WORKSPACE_PATHS } from "../../workspace/paths.js";

const TOKEN_BYTES = 32; // 64 hex chars
// Below this length a random 32-byte token would be 64 hex chars;
// anything shorter from the env override is almost certainly a
// placeholder like "test" that leaked into production. Warn, don't
// block — the operator might have reasons we don't see.
const MIN_RECOMMENDED_CHARS = 32;

let currentToken: string | null = null;

// The token code inside the Docker sandbox uses (#3855). The sandbox mounts the
// workspace, so it must never see the owner token; this one reaches only the
// routes in `./sandboxTokenAccess.ts`.
const sandboxCredential: { token: string | null; filePath: string | null } = { token: null, filePath: null };

/**
 * The token the server is currently using. Null until
 * `generateAndWriteToken` has been called. `bearerAuth` reads this on
 * every request.
 */
export function getCurrentToken(): string | null {
  return currentToken;
}

/**
 * Generate (or take from the env override) the startup token, store
 * it in memory, and mirror it to the workspace file (mode 0600,
 * atomic).
 *
 * @param tokenPath Injected for tests so they can target a tmp
 *   directory; production callers rely on the default
 *   `WORKSPACE_PATHS.sessionToken`.
 * @param override Injected for tests. Production callers pass
 *   `env.authTokenOverride` from `server/env.ts`. When non-empty the
 *   override is used verbatim instead of generating random bytes.
 */
export async function generateAndWriteToken(tokenPath: string = WORKSPACE_PATHS.sessionToken, override?: string): Promise<string> {
  const token = resolveToken(override);
  currentToken = token;
  await writeFileAtomic(tokenPath, token, { mode: 0o600 });
  return token;
}

function resolveToken(override: string | undefined): string {
  if (isNonEmptyString(override)) {
    if (override.length < MIN_RECOMMENDED_CHARS) {
      // Visible on startup so a half-typed override doesn't silently
      // become a security hole in dev.
      log.warn("auth", "MULMOCLAUDE_AUTH_TOKEN is shorter than the recommended 32 characters", { length: override.length });
    }
    return override;
  }
  return randomBytes(TOKEN_BYTES).toString("hex");
}

/**
 * Best-effort removal of the token file. Never throws; a missing file
 * is a success for our purposes (nothing to clean up). Caller is
 * responsible for not using the in-memory token after calling this.
 */
export async function deleteTokenFile(tokenPath: string = WORKSPACE_PATHS.sessionToken): Promise<void> {
  try {
    await promises.unlink(tokenPath);
  } catch {
    /* already gone — nothing to do */
  }
}

/** The sandbox token, or null until `generateAndWriteSandboxToken` has run. */
export function getSandboxToken(): string | null {
  return sandboxCredential.token;
}

/** Outside the workspace, which the sandbox mounts read-write. Keyed by process,
 *  not port: two servers can be handed the same port (`PORT=0`, or racing for a
 *  free one) before either binds, and must not overwrite or delete each other's. */
export function sandboxTokenFilePath(processId: number = process.pid, home: string = homedir()): string {
  return path.join(home, ".mulmoclaude", `sandbox-token-${processId}`);
}

/** Generate this startup's sandbox token and mirror it to `filePath` (0600),
 *  which the sandbox sees in place of its `.session-token`. */
export async function generateAndWriteSandboxToken(filePath: string): Promise<string> {
  const token = randomBytes(TOKEN_BYTES).toString("hex");
  await writeFileAtomic(filePath, token, { mode: 0o600 });
  sandboxCredential.token = token;
  sandboxCredential.filePath = filePath;
  removeSandboxTokenFileOnExit();
  return token;
}

// Any Node exit, failed starts included, not only a graceful shutdown: the file is
// named by pid, so a later start would not overwrite it. A hard kill still leaves it.
const sandboxExitCleanup = { registered: false };
function removeSandboxTokenFileOnExit(): void {
  if (sandboxExitCleanup.registered) return;
  sandboxExitCleanup.registered = true;
  process.once("exit", () => {
    if (sandboxCredential.filePath !== null) rmSync(sandboxCredential.filePath, { force: true });
  });
}

/** The file to overlay the sandbox's `.session-token` with. Throws until it is
 *  written: a sandbox started without the overlay would read the owner token. */
export function requireSandboxTokenFile(): string {
  if (sandboxCredential.filePath === null) throw new Error("the sandbox token file has not been written; refusing to start the sandbox");
  return sandboxCredential.filePath;
}

export async function deleteSandboxTokenFile(): Promise<void> {
  if (sandboxCredential.filePath !== null) await deleteTokenFile(sandboxCredential.filePath);
}

/**
 * Test-only: reset module state so a suite can simulate fresh startup
 * without reloading the module. Not exported to production callers.
 */
export function __resetForTests(): void {
  currentToken = null;
  sandboxCredential.token = null;
  sandboxCredential.filePath = null;
}
