import { execFile } from "child_process";
import { promisify } from "util";
import { setTimeout as sleep } from "timers/promises";
import { chmodSync, existsSync, readdirSync, statSync } from "fs";
import { readFile } from "fs/promises";
import { createRequire } from "module";
import { userInfo } from "os";
import { dirname, join } from "path";
import { log } from "./logger/index.js";
import { ONE_SECOND_MS, SUBPROCESS_PROBE_TIMEOUT_MS } from "../utils/time.js";
import { writeFileAtomic } from "../utils/files/atomic.js";
import { claudeConfigDir, claudeCredentialsPath } from "../utils/claudeConfigPath.js";
import { createCredentialsRefresher } from "./credentialsRefresh.js";
import {
  classifyCredentials,
  credentialStoreKind,
  pickCredentials,
  readBestCredentials,
  renewalEnv,
  settingsSelectOtherAuth,
  validAccessToken,
} from "./credentialsState.js";
import { claudeBinPath } from "../utils/claudeBin.js";
import { pollUntil } from "../utils/pollUntil.js";

const execFileAsync = promisify(execFile);

const SPAWN_HELPER_EXEC_BITS = 0o111;

const CREDENTIALS_PATH = claudeCredentialsPath();
const KEYCHAIN_SERVICE = "Claude Code-credentials";

/** Maximum time to wait for the renewed token to reach the Keychain. */
const PTY_TIMEOUT_MS = 30 * ONE_SECOND_MS;
/** Delay before sending input to the claude CLI. */
const PTY_INPUT_DELAY_MS = 3 * ONE_SECOND_MS;
const RENEWAL_POLL_INTERVAL_MS = ONE_SECOND_MS;

async function findKeychainPassword(lookupArgs: readonly string[]): Promise<string | null> {
  try {
    // Bounded: a locked Keychain can hold `security` on a prompt, and the renewal's deadline depends on every read returning.
    const { stdout } = await execFileAsync("security", ["find-generic-password", ...lookupArgs, "-w"], { timeout: SUBPROCESS_PROBE_TIMEOUT_MS });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

function currentUserName(): string | null {
  try {
    return userInfo().username;
  } catch {
    return null;
  }
}

/** Read the credentials from the macOS Keychain. Claude Code stores its own
 *  item under the OS user name; the service-only lookup still covers installs
 *  that use another account name, and the better of the two wins. */
export async function readFromKeychain(): Promise<string | null> {
  const account = currentUserName();
  const lookups = [...(account === null ? [] : [["-s", KEYCHAIN_SERVICE, "-a", account]]), ["-s", KEYCHAIN_SERVICE]];
  const candidates = await Promise.all(lookups.map(findKeychainPassword));
  return pickCredentials(candidates, Date.now());
}

/** The host's credentials file, where Claude Code keeps its login off macOS. */
async function readCredentialsFile(): Promise<string | null> {
  try {
    return await readFile(CREDENTIALS_PATH, "utf-8");
  } catch {
    return null;
  }
}

interface CredentialStore {
  name: string;
  read: () => Promise<string | null>;
  /** Mirror a fresh login to the credentials file; a no-op where the file IS the store. */
  write: (credentials: string) => Promise<void>;
}

// On macOS a login the CLI could not put in the Keychain stays in the file, so renewal
// and the sandbox handoff both read the better of the two.
const readKeychainOrFile = (): Promise<string | null> => readBestCredentials([readFromKeychain, readCredentialsFile], Date.now);

const credentialStore = (): CredentialStore =>
  credentialStoreKind(process.platform) === "keychain"
    ? { name: `the macOS Keychain or ${CREDENTIALS_PATH}`, read: readKeychainOrFile, write: writeCredentialsFile }
    : { name: CREDENTIALS_PATH, read: readCredentialsFile, write: async () => {} };

async function storeHasValidToken(read: CredentialStore["read"]): Promise<boolean> {
  const credentials = await read();
  return credentials !== null && classifyCredentials(credentials, Date.now()).kind === "valid";
}

// The resolved binary, not a bare `claude`: node-pty on Windows does not append `.exe`.
// Only the allowlisted environment: whatever the CLI authenticates with first would be billed instead.
function spawnClaude(pty: typeof import("node-pty")): import("node-pty").IPty {
  return pty.spawn(claudeBinPath(), [], { name: "xterm-color", cols: 80, rows: 30, cwd: process.cwd(), env: renewalEnv(process.env, process.platform) });
}

/**
 * Spawn `claude` interactively via a PTY and send it a message: the API call
 * that follows makes the CLI refresh its expired OAuth token and write it back
 * to its store. Success is judged by the store holding a valid token, not by the CLI's reply, so the reply's language does not matter and
 * the CLI is stopped as soon as the token is in.
 */
async function awaitTokenRenewal(pty: typeof import("node-pty"), read: CredentialStore["read"]): Promise<boolean> {
  const proc = spawnClaude(pty);
  const state = { exited: false };
  proc.onExit(() => {
    state.exited = true;
  });
  // Drain the output so a full PTY buffer cannot stall the CLI; its content is not needed.
  proc.onData(() => {});
  const promptTimer = setTimeout(() => {
    if (!state.exited) proc.write("hi\r");
  }, PTY_INPUT_DELAY_MS);
  try {
    const renewed = await pollUntil({
      check: () => storeHasValidToken(read),
      shouldStop: () => state.exited,
      timeoutMs: PTY_TIMEOUT_MS,
      intervalMs: RENEWAL_POLL_INTERVAL_MS,
      now: () => Date.now(),
      sleep,
    });
    if (!renewed)
      log.error(
        "credentials",
        state.exited ? "claude CLI exited before the token was renewed" : `Token renewal timed out after ${PTY_TIMEOUT_MS / ONE_SECOND_MS}s`,
      );
    return renewed;
  } finally {
    clearTimeout(promptTimer);
    if (!state.exited) proc.kill();
  }
}

/** node-pty's prebuilds directory, resolved from wherever it's installed
 *  (hoisted or nested), or null when node-pty can't be found. */
export function nodePtyPrebuildsDir(): string | null {
  try {
    const require = createRequire(import.meta.url);
    let dir = dirname(require.resolve("node-pty"));
    while (dir !== dirname(dir)) {
      if (existsSync(join(dir, "prebuilds"))) return join(dir, "prebuilds");
      dir = dirname(dir);
    }
  } catch {
    // node-pty not resolvable — nothing to fix
  }
  return null;
}

/** Restore +x on one prebuild's `spawn-helper`, if it's a regular file that
 *  lacks it. Errors are per-entry so one bad platform bundle can't abort the
 *  repair of the others. */
function restoreSpawnHelperExec(helper: string): void {
  try {
    if (!existsSync(helper)) return;
    const info = statSync(helper);
    if (!info.isFile()) return;
    if ((info.mode | SPAWN_HELPER_EXEC_BITS) !== info.mode) chmodSync(helper, info.mode | SPAWN_HELPER_EXEC_BITS);
  } catch {
    // best-effort — skip this entry, keep repairing the rest
  }
}

/** Runtime backstop for `posix_spawnp failed`. node-pty execs its prebuilt
 *  `spawn-helper` before the target command, but ships it mode 644 in the npm
 *  tarball; an install that skipped lifecycle scripts (`--ignore-scripts`,
 *  some `npm ci` setups) leaves it non-executable and every spawn throws. The
 *  postinstall normally restores +x — this covers installs that never ran it,
 *  so it also protects end users who never run the test suite. Best-effort:
 *  any failure is swallowed and we still attempt the spawn. */
export function ensureSpawnHelperExecutable(): void {
  const prebuilds = nodePtyPrebuildsDir();
  if (prebuilds === null) return;
  let platforms: string[];
  try {
    platforms = readdirSync(prebuilds);
  } catch {
    return;
  }
  for (const platform of platforms) restoreSpawnHelperExec(join(prebuilds, platform, "spawn-helper"));
}

async function readTextOrNull(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, "utf-8");
  } catch {
    return null;
  }
}

// The settings the renewal CLI reads: the profile's, and the project's at its working directory.
async function settingsSelectingOtherAuth(): Promise<boolean> {
  const projectDir = join(process.cwd(), ".claude");
  const paths = [join(claudeConfigDir(), "settings.json"), join(projectDir, "settings.json"), join(projectDir, "settings.local.json")];
  const texts = await Promise.all(paths.map(readTextOrNull));
  return texts.some(settingsSelectOtherAuth);
}

async function renewTokenViaPty(read: CredentialStore["read"]): Promise<boolean> {
  // The CLI would bill that account and leave the stored login expired.
  if (await settingsSelectingOtherAuth()) {
    log.warn(
      "credentials",
      "Claude Code settings select another way to authenticate (apiKeyHelper or an auth variable in env); not renewing the login through the CLI",
    );
    return false;
  }
  // Dynamic import — node-pty is a native module that may not be present
  // on all platforms. Guard with try/catch.
  let pty: typeof import("node-pty");
  try {
    pty = await import("node-pty");
  } catch {
    log.error("credentials", "node-pty not available, cannot renew token");
    return false;
  }

  ensureSpawnHelperExecutable();
  return awaitTokenRenewal(pty, read);
}

export async function writeCredentialsFile(credentials: string): Promise<void> {
  // Atomic so a readers mid-refresh can't see a truncated creds
  // file; mode preserves the 0o600 we always set on this file.
  await writeFileAtomic(CREDENTIALS_PATH, `${credentials}\n`, { mode: 0o600 });
  log.info("credentials", "Fresh credentials written to ~/.claude/.credentials.json");
}

const store = credentialStore();
const sharedRefresh = createCredentialsRefresher({
  storeName: store.name,
  readCredentials: store.read,
  renewViaCli: () => renewTokenViaPty(store.read),
  writeCredentials: store.write,
  nowMs: () => Date.now(),
});

/**
 * Make sure the host's login holds a valid access token, renewing it through
 * the host's own `claude` CLI when it has expired. On macOS the login is also
 * mirrored to ~/.claude/.credentials.json.
 *
 * Each renewal is a billed Claude session, so credentials that no renewal can
 * fix are rejected up front and repeated failures stop further attempts.
 * Returns true if a valid token is in the store afterwards.
 */
export async function refreshCredentials(): Promise<boolean> {
  return sharedRefresh();
}

/** The access token the sandbox runs with (#3865): the host keeps the refresh
 *  token, so nothing in the container can rotate the login. Null when the store
 *  holds no valid token. */
export async function sandboxAccessToken(): Promise<string | null> {
  const credentials = await store.read();
  return credentials === null ? null : validAccessToken(credentials, Date.now());
}
