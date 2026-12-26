import { execFile } from "child_process";
import { promisify } from "util";
import { setTimeout as sleep } from "timers/promises";
import { chmodSync, existsSync, readdirSync, statSync } from "fs";
import { createRequire } from "module";
import { homedir, userInfo } from "os";
import { dirname, join } from "path";
import { log } from "./logger/index.js";
import { env } from "./env.js";
import { ONE_SECOND_MS, SUBPROCESS_PROBE_TIMEOUT_MS } from "../utils/time.js";
import { isRecord } from "../utils/types.js";
import { writeFileAtomic } from "../utils/files/atomic.js";
import { readSmallRegularFile, type SmallFileRead } from "../utils/files/smallRegularFile.js";
import { claudeConfigDir, claudeCredentialsPath } from "../utils/claudeConfigPath.js";
import { createCredentialsRefresher, type CliRenewal } from "./credentialsRefresh.js";
import { claudeKeychainServices, isSeparateProfile } from "./claudeKeychainService.js";
import {
  classifyCredentials,
  credentialStoreKind,
  keychainOrFileReader,
  ownFileLogin,
  pickCredentials,
  renewalEnv,
  settingsAuthCheck,
  type SettingsAuthCheck,
  validSandboxLogin,
} from "./credentialsState.js";
import type { SandboxLogin } from "../utils/claudeOauthEnv.js";
import { claudeBinPath } from "../utils/claudeBin.js";
import { shortenHome } from "../utils/diagnostics/report.js";
import { pollUntil } from "../utils/pollUntil.js";

const execFileAsync = promisify(execFile);

const SPAWN_HELPER_EXEC_BITS = 0o111;

const CREDENTIALS_PATH = claudeCredentialsPath();
/** For messages: logs do not name the user's home. */
const SHOWN_CREDENTIALS_PATH = shortenHome(CREDENTIALS_PATH, homedir());

/** Maximum time to wait for the renewed token to reach the Keychain. */
const PTY_TIMEOUT_MS = 30 * ONE_SECOND_MS;
/** Delay before sending input to the claude CLI. */
const PTY_INPUT_DELAY_MS = 3 * ONE_SECOND_MS;
const RENEWAL_POLL_INTERVAL_MS = ONE_SECOND_MS;

// What `security` exits with when no item matches; any other failure leaves the answer unknown.
const SECURITY_ITEM_NOT_FOUND = 44;
const isItemNotFound = (error: unknown): boolean => isRecord(error) && error.code === SECURITY_ITEM_NOT_FOUND;

/** The item's password, or null when there is no such item. Rejects when the Keychain could not answer. */
async function queryKeychain(lookupArgs: readonly string[]): Promise<string | null> {
  try {
    // Bounded: a locked Keychain can hold `security` on a prompt, and the renewal's deadline depends on every read returning.
    const { stdout } = await execFileAsync("security", ["find-generic-password", ...lookupArgs, "-w"], { timeout: SUBPROCESS_PROBE_TIMEOUT_MS });
    return stdout.trim() || null;
  } catch (error) {
    if (isItemNotFound(error)) return null;
    throw error;
  }
}

async function findKeychainPassword(lookupArgs: readonly string[]): Promise<string | null> {
  try {
    return await queryKeychain(lookupArgs);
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

export type KeychainLookup = (lookupArgs: readonly string[]) => Promise<string | null>;

// Claude Code stores an item under the OS user name; the service-only lookup still covers
// installs that use another account name.
function serviceLookups(service: string, account: string | null): string[][] {
  return [...(account === null ? [] : [["-s", service, "-a", account]]), ["-s", service]];
}

const DEFAULT_CONFIG_DIR = claudeConfigDir(homedir(), "");

/** The Keychain items that can hold this server's Claude profile login. */
export const profileKeychainServices = (): string[] => claudeKeychainServices(env.claudeConfigDir, DEFAULT_CONFIG_DIR);

/** Read the profile's login from the macOS Keychain; the best of its items wins. The CLI can
 *  leave the hashed item for the default dir with empty tokens and keep them in the default item. */
export async function readFromKeychain(
  services: readonly string[] = profileKeychainServices(),
  find: KeychainLookup = findKeychainPassword,
): Promise<string | null> {
  const account = currentUserName();
  const lookups = services.flatMap((service) => serviceLookups(service, account));
  return pickCredentials(await Promise.all(lookups.map(find)), Date.now());
}

// Far above any real login or settings file; a bound so a special file cannot run away.
const MAX_CONFIG_FILE_BYTES = 1024 * 1024;

const textOrNull = (read: SmallFileRead): string | null => (read.kind === "text" ? read.text : null);

/** The host's credentials file, where Claude Code keeps its login off macOS. */
async function readCredentialsFile(): Promise<string | null> {
  return textOrNull(readSmallRegularFile(CREDENTIALS_PATH, MAX_CONFIG_FILE_BYTES));
}

function readDefaultFile(): string | null {
  const read = readSmallRegularFile(claudeCredentialsPath(homedir(), ""), MAX_CONFIG_FILE_BYTES);
  if (read.kind === "refused") throw new Error(`the default credentials file could not be read: ${read.reason}`);
  return textOrNull(read);
}

/** Every login the default profile holds, unranked: a copy can match one that is not the best.
 *  Rejects unless all of them could be looked up, the OS account's items included. */
async function readDefaultLogins(): Promise<(string | null)[]> {
  const account = userInfo().username;
  const lookups = claudeKeychainServices(DEFAULT_CONFIG_DIR, DEFAULT_CONFIG_DIR).flatMap((service) => serviceLookups(service, account));
  return [readDefaultFile(), ...(await Promise.all(lookups.map(queryKeychain)))];
}

async function readOtherProfileFile(): Promise<string | null> {
  try {
    return await ownFileLogin(readCredentialsFile, readDefaultLogins);
  } catch {
    // The error is not logged: a failed `security` call can carry what it printed.
    log.warn("credentials", `ignoring ${SHOWN_CREDENTIALS_PATH}: the default profile's login could not be read to tell whether this is a copy of it`);
    return null;
  }
}

// Beside the Keychain only: elsewhere the file is the one place a login can be.
const readProfileFile = (): Promise<string | null> =>
  isSeparateProfile(env.claudeConfigDir, DEFAULT_CONFIG_DIR) ? readOtherProfileFile() : readCredentialsFile();

interface CredentialStore {
  name: string;
  read: () => Promise<string | null>;
}

// On macOS a login the CLI could not put in the Keychain stays in the file, so renewal
// and the sandbox handoff both read the better of the two.
const credentialStore = (): CredentialStore =>
  credentialStoreKind(process.platform) === "keychain"
    ? {
        name: `the macOS Keychain or ${SHOWN_CREDENTIALS_PATH}`,
        read: keychainOrFileReader({ readKeychain: readFromKeychain, readFile: readProfileFile, nowMs: Date.now }),
      }
    : { name: SHOWN_CREDENTIALS_PATH, read: readCredentialsFile };

async function storeHasValidToken(read: CredentialStore["read"]): Promise<boolean> {
  const credentials = await read();
  return credentials !== null && classifyCredentials(credentials, Date.now()).kind === "valid";
}

/** The part of a PTY the renewal uses; node-pty's `IPty` satisfies it. */
export interface RenewalPty {
  onExit: (listener: () => void) => unknown;
  onData: (listener: (data: string) => void) => unknown;
  write: (data: string) => void;
  kill: () => void;
}

export interface PtyLaunchOptions {
  name: string;
  cols: number;
  rows: number;
  cwd: string;
  env: Record<string, string>;
}

export type SpawnPty = (file: string, args: string[], options: PtyLaunchOptions) => RenewalPty;

export interface PtyRenewalDeps {
  /** node-pty's `spawn`, or null when the native module is unavailable. */
  loadSpawn: () => Promise<SpawnPty | null>;
  /** The CLI to launch: resolved, since node-pty on Windows does not append `.exe`. */
  binPath: () => string;
  /** Where the renewal CLI runs, and so whose project settings it reads. */
  cwd: string;
  configDir: string;
}

// Only the allowlisted environment: whatever the CLI authenticates with first would be billed instead.
function spawnClaude(spawn: SpawnPty, binPath: string, cwd: string): RenewalPty {
  return spawn(binPath, [], { name: "xterm-color", cols: 80, rows: 30, cwd, env: renewalEnv(process.env, process.platform) });
}

/**
 * Spawn `claude` interactively via a PTY and send it a message: the API call
 * that follows makes the CLI refresh its expired OAuth token and write it back
 * to its store. Success is judged by the store holding a valid token, not by the CLI's reply, so the reply's language does not matter and
 * the CLI is stopped as soon as the token is in.
 */
async function awaitTokenRenewal(proc: RenewalPty, read: CredentialStore["read"]): Promise<boolean> {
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

const SETTINGS_PROBLEMS: Record<SettingsAuthCheck, string | null> = {
  absent: null,
  clear: null,
  "selects-other-auth": "selects another way to authenticate (apiKeyHelper, an AWS credential hook, or an auth variable in env)",
  unparseable: "could not be checked (not a JSON object)",
};

function settingsFileProblem(settingsPath: string): string | null {
  const read = readSmallRegularFile(settingsPath, MAX_CONFIG_FILE_BYTES);
  if (read.kind === "refused") return `could not be checked (${read.reason})`;
  return SETTINGS_PROBLEMS[settingsAuthCheck(textOrNull(read))] ?? null;
}

// The settings the renewal CLI reads: the profile's, and the project's at its working directory.
// Why renewal must not run, or null: the CLI would bill that account and leave the login expired,
// and settings it cannot judge are treated the same way.
function settingsBlockingRenewal(deps: PtyRenewalDeps): string | null {
  const projectDir = join(deps.cwd, ".claude");
  const paths = [join(deps.configDir, "settings.json"), join(projectDir, "settings.json"), join(projectDir, "settings.local.json")];
  const blocking = paths.map((settingsPath) => ({ settingsPath, problem: settingsFileProblem(settingsPath) })).find(({ problem }) => problem !== null);
  return blocking === undefined ? null : `${blocking.settingsPath} ${blocking.problem}`;
}

// Dynamic import — node-pty is a native module that may not be present on all platforms.
async function loadNodePtySpawn(): Promise<SpawnPty | null> {
  try {
    const pty = await import("node-pty");
    ensureSpawnHelperExecutable();
    return pty.spawn;
  } catch {
    return null;
  }
}

const productionPtyDeps = (): PtyRenewalDeps => ({ loadSpawn: loadNodePtySpawn, binPath: claudeBinPath, cwd: process.cwd(), configDir: claudeConfigDir() });

/** Renew the host login by launching its `claude` CLI in a PTY: "responded" once the store holds a valid token. */
export async function renewTokenViaPty(read: CredentialStore["read"], deps: PtyRenewalDeps = productionPtyDeps()): Promise<CliRenewal> {
  const spawn = await deps.loadSpawn();
  if (spawn === null) {
    log.error("credentials", "node-pty not available, cannot renew token");
    return "failed";
  }
  // Resolving the CLI can run probe processes; settings saved meanwhile are judged below.
  const binPath = deps.binPath();
  // Last before the launch, with nothing awaited or probed in between.
  const blocked = settingsBlockingRenewal(deps);
  if (blocked !== null) {
    log.warn("credentials", `not renewing the login through the CLI: ${shortenHome(blocked, homedir())}`);
    return "blocked";
  }
  return (await awaitTokenRenewal(spawnClaude(spawn, binPath, deps.cwd), read)) ? "responded" : "failed";
}

export async function writeCredentialsFile(credentials: string): Promise<void> {
  // Atomic so a readers mid-refresh can't see a truncated creds
  // file; mode preserves the 0o600 we always set on this file.
  await writeFileAtomic(CREDENTIALS_PATH, `${credentials}\n`, { mode: 0o600 });
  log.info("credentials", `Fresh credentials written to ${SHOWN_CREDENTIALS_PATH}`);
}

const store = credentialStore();
const sharedRefresh = createCredentialsRefresher({
  storeName: store.name,
  readCredentials: store.read,
  renewViaCli: () => renewTokenViaPty(store.read),
  nowMs: () => Date.now(),
});

/**
 * Make sure the host's login holds a valid access token, renewing it through
 * the host's own `claude` CLI when it has expired. Nothing is written back:
 * the CLI owns the Keychain and the credentials file.
 *
 * Each renewal is a billed Claude session, so credentials that no renewal can
 * fix are rejected up front and repeated failures stop further attempts.
 * Returns true if a valid token is in the store afterwards.
 */
export async function refreshCredentials(): Promise<boolean> {
  return sharedRefresh();
}

/** The access token the sandbox runs with, and its scopes (#3865): the host keeps the refresh
 *  token, so nothing in the container can rotate the login. Null when the store
 *  holds no valid token. */
export async function readSandboxLogin(): Promise<SandboxLogin | null> {
  const credentials = await store.read();
  return credentials === null ? null : validSandboxLogin(credentials, Date.now());
}
