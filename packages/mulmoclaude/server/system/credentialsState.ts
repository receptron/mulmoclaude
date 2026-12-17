import { isRecord } from "../utils/types.js";
import { ONE_MINUTE_MS } from "../utils/time.js";
import { CLAUDE_OAUTH_TOKEN_ENV, onlyEnvNames } from "../utils/claudeOauthEnv.js";

/** Safety margin — treat tokens as expired 60s before actual expiry. */
const EXPIRY_MARGIN_MS = ONE_MINUTE_MS;

/** Every renewal launches a real, billed `claude` session, so a failing one is retried sparingly. */
export const RENEWAL_RETRY_COOLDOWN_MS = 5 * ONE_MINUTE_MS;
export const MAX_CONSECUTIVE_RENEWAL_FAILURES = 3;

export type CredentialsVerdict = { kind: "valid"; expiresMs: number } | { kind: "expired"; expiresMs: number | null } | { kind: "unusable"; reason: string };

export interface RenewalHistory {
  consecutiveFailures: number;
  lastFailureMs: number | null;
}

export type RenewalDecision = { kind: "attempt" } | { kind: "cooldown"; retryInMs: number } | { kind: "exhausted" };

export const NO_RENEWAL_FAILURES: RenewalHistory = { consecutiveFailures: 0, lastFailureMs: null };

function readOauth(raw: string): Record<string, unknown> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  return isRecord(parsed.claudeAiOauth) ? parsed.claudeAiOauth : null;
}

/** The token's expiry as epoch milliseconds, or null when the JSON is
 *  unparseable or carries no usable expiry.
 *
 *  Claude's Keychain blob stores `expiresAt` as a number (epoch ms); older CLI
 *  builds wrote an ISO string. Accept both. A prior `typeof === "string"` guard
 *  silently rejected the numeric form, so every token read as "no expiry →
 *  expired" and forced a PTY renew of the CLI on every Docker run. */
export function readExpiresAt(raw: string): number | null {
  const expiresAt = readOauth(raw)?.expiresAt;
  if (typeof expiresAt === "number") return Number.isFinite(expiresAt) ? expiresAt : null;
  if (typeof expiresAt === "string") {
    const parsedMs = Date.parse(expiresAt);
    return Number.isNaN(parsedMs) ? null : parsedMs;
  }
  return null;
}

function isNonEmptyString(value: unknown): boolean {
  return typeof value === "string" && value.length > 0;
}

// What can travel as an environment value and an HTTP header; anything else is not a token.
const TOKEN_SHAPE = /^[\x21-\x7e]+$/;
const isUsableToken = (value: unknown): value is string => typeof value === "string" && TOKEN_SHAPE.test(value);

/** Decide what the Keychain blob allows. Renewal is the CLI spending its
 *  refresh token, so without one no renewal can succeed and none is worth
 *  a billed session. */
export function classifyCredentials(raw: string, nowMs: number): CredentialsVerdict {
  const oauth = readOauth(raw);
  if (oauth === null) return { kind: "unusable", reason: "no claudeAiOauth block" };
  const expiresMs = readExpiresAt(raw);
  if (isUsableToken(oauth.accessToken) && expiresMs !== null && nowMs < expiresMs - EXPIRY_MARGIN_MS) return { kind: "valid", expiresMs };
  if (!isNonEmptyString(oauth.refreshToken)) return { kind: "unusable", reason: "the token needs renewing and the refresh token is empty" };
  return { kind: "expired", expiresMs };
}

/** Where Claude Code keeps the host's login: the Keychain on macOS, the credentials file elsewhere. */
export function credentialStoreKind(platform: typeof process.platform): "keychain" | "file" {
  return platform === "darwin" ? "keychain" : "file";
}

// Claude Code authenticates with any of these before the stored login, so a renewal
// CLI that saw one would bill that account and leave the login it renews expired.
const AUTH_SELECTING_ENV = [
  CLAUDE_OAUTH_TOKEN_ENV,
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_PROFILE",
  "ANTHROPIC_FEDERATION_RULE_ID",
  "ANTHROPIC_ORGANIZATION_ID",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
];
const AUTH_SELECTING_SETTINGS = ["apiKeyHelper", "awsAuthRefresh", "awsCredentialExport"];

// What the renewal CLI may inherit: enough to start, find its config and reach the
// network. Everything else is dropped, so a new way to select an account is not let through.
const RENEWAL_ENV_NAMES = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TERM",
  "LANG",
  "TZ",
  "TMPDIR",
  "TMP",
  "TEMP",
  "CLAUDE_CONFIG_DIR",
  "CLAUDE_CODE_GIT_BASH_PATH",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_CACHE_HOME",
  "XDG_RUNTIME_DIR",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "SystemRoot",
  "SystemDrive",
  "windir",
  "ComSpec",
  "PATHEXT",
  "USERPROFILE",
  "USERNAME",
  "APPDATA",
  "LOCALAPPDATA",
  "HOMEDRIVE",
  "HOMEPATH",
  "ProgramData",
  "ProgramFiles",
];
const RENEWAL_ENV_PREFIXES = ["LC_"];

/** The renewal CLI's environment: only the variables listed above. */
export function renewalEnv(hostEnv: Readonly<Record<string, string | undefined>>, platform: typeof process.platform): Record<string, string> {
  return onlyEnvNames(hostEnv, RENEWAL_ENV_NAMES, RENEWAL_ENV_PREFIXES, platform);
}

const selectsAuthViaEnv = (env: unknown): boolean => isRecord(env) && Object.keys(env).some((name) => AUTH_SELECTING_ENV.includes(name.toUpperCase()));

/** Whether a settings file's text would make Claude Code authenticate with something
 *  other than the stored login: a key helper or an auth variable in its `env`.
 *  Unreadable text selects nothing. */
export function settingsSelectOtherAuth(settingsText: string | null): boolean {
  if (settingsText === null) return false;
  try {
    const settings: unknown = JSON.parse(settingsText);
    if (!isRecord(settings)) return false;
    return AUTH_SELECTING_SETTINGS.some((key) => isNonEmptyString(settings[key])) || selectsAuthViaEnv(settings.env);
  } catch {
    return false;
  }
}

export interface KeychainOrFileIo {
  readKeychain: () => Promise<string | null>;
  readFile: () => Promise<string | null>;
  writeFile: (credentials: string) => Promise<void>;
  nowMs: () => number;
}

/** macOS: the Keychain and the credentials file read as one store, the better
 *  login winning. Only a Keychain login is mirrored to the file: writing back
 *  what came from the file could replace a newer login saved there meanwhile. */
export function keychainOrFileStore(storeIo: KeychainOrFileIo): { read: () => Promise<string | null>; write: (credentials: string) => Promise<void> } {
  return {
    read: () => readBestCredentials([storeIo.readKeychain, storeIo.readFile], storeIo.nowMs),
    write: async (credentials) => {
      if ((await storeIo.readKeychain()) === credentials) await storeIo.writeFile(credentials);
    },
  };
}

/** The best login among several stores, ranked as `pickCredentials` ranks them. */
export async function readBestCredentials(reads: readonly (() => Promise<string | null>)[], nowMs: () => number): Promise<string | null> {
  const candidates = await Promise.all(reads.map((read) => read()));
  return pickCredentials(candidates, nowMs());
}

// Printable ASCII without spaces: anything else cannot be an OAuth token, and a
// control character would make spawn throw with the value in its message.

/** The access token, while it is valid, for a process that is to use it
 *  without ever seeing the refresh token. */
export function validAccessToken(raw: string, nowMs: number): string | null {
  if (classifyCredentials(raw, nowMs).kind !== "valid") return null;
  const accessToken = readOauth(raw)?.accessToken;
  return isUsableToken(accessToken) ? accessToken : null;
}

export function renewalDecision(history: RenewalHistory, nowMs: number): RenewalDecision {
  if (history.consecutiveFailures >= MAX_CONSECUTIVE_RENEWAL_FAILURES) return { kind: "exhausted" };
  if (history.lastFailureMs === null) return { kind: "attempt" };
  const retryInMs = history.lastFailureMs + RENEWAL_RETRY_COOLDOWN_MS - nowMs;
  return retryInMs > 0 ? { kind: "cooldown", retryInMs } : { kind: "attempt" };
}

export function recordRenewal(history: RenewalHistory, succeeded: boolean, nowMs: number): RenewalHistory {
  if (succeeded) return NO_RENEWAL_FAILURES;
  return { consecutiveFailures: history.consecutiveFailures + 1, lastFailureMs: nowMs };
}

const VERDICT_RANK: Record<CredentialsVerdict["kind"], number> = { valid: 2, expired: 1, unusable: 0 };

/** The most usable of several Keychain reads (valid, then expired, then
 *  unusable); ties keep the earlier one. Several items can share the service
 *  name, and `security` does not promise which one a service-only lookup returns. */
export function pickCredentials(candidates: readonly (string | null)[], nowMs: number): string | null {
  const ranked = candidates.flatMap((raw) => (raw === null ? [] : [{ raw, rank: VERDICT_RANK[classifyCredentials(raw, nowMs).kind] }]));
  const best = ranked.reduce<(typeof ranked)[number] | null>((top, entry) => (top === null || entry.rank > top.rank ? entry : top), null);
  return best?.raw ?? null;
}
