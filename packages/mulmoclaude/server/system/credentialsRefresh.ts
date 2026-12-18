import { log } from "./logger/index.js";
import { ONE_SECOND_MS } from "../utils/time.js";
import { makeSharedRun } from "../utils/sharedRun.js";
import { classifyCredentials, NO_RENEWAL_FAILURES, recordRenewal, renewalDecision, type RenewalHistory } from "./credentialsState.js";

/** One try at renewing through the CLI. "blocked": settings forbade the launch, so nothing ran. */
export type CliRenewal = "responded" | "failed" | "blocked";

type RenewalResult = "renewed" | "failed" | "blocked";

/** The side effects a refresh needs; injected so the "never launch a billed
 *  renewal that cannot succeed" wiring is testable without a real store. */
export interface CredentialsRefreshIo {
  /** Where the host's login lives, for log lines: the macOS Keychain or the credentials file. */
  storeName: string;
  readCredentials: () => Promise<string | null>;
  /** Launch the `claude` CLI to renew — a billed session — unless settings forbid it. */
  renewViaCli: () => Promise<CliRenewal>;
  nowMs: () => number;
}

interface RefreshContext {
  refreshIo: CredentialsRefreshIo;
  history: RenewalHistory;
}

const RELOGIN_HINT =
  "Run `claude /login` on the host (with the server's CLAUDE_CONFIG_DIR, if it sets one); MulmoClaude picks the new login up on the next turn.";

/** Renew through the CLI and re-read the store: "renewed" only when it now holds a valid token. */
async function renewAndReread({ refreshIo }: RefreshContext): Promise<RenewalResult> {
  const launch = await refreshIo.renewViaCli();
  if (launch === "blocked") return "blocked";
  if (launch === "failed") {
    log.error("credentials", "Token renewal via claude CLI failed");
    return "failed";
  }
  const credentials = await refreshIo.readCredentials();
  // The PTY check is a proxy for "Claude responded", not proof that the stored login was refreshed.
  const verdict = credentials === null ? null : classifyCredentials(credentials, refreshIo.nowMs());
  if (verdict?.kind !== "valid") {
    log.error("credentials", `${refreshIo.storeName} still has no valid token after renewal (${verdict?.kind ?? "missing"})`);
    return "failed";
  }
  log.info("credentials", "Token renewed successfully via claude CLI");
  return "renewed";
}

/** A throw still counts as a failed attempt; otherwise it would slip past the cap on every call. */
async function renewAndRereadOrFailed(context: RefreshContext): Promise<RenewalResult> {
  try {
    return await renewAndReread(context);
  } catch (err) {
    log.error("credentials", "Token renewal threw", { error: String(err) });
    return "failed";
  }
}

function canAttemptRenewal(context: RefreshContext): boolean {
  const decision = renewalDecision(context.history, context.refreshIo.nowMs());
  if (decision.kind === "attempt") return true;
  if (decision.kind === "cooldown") {
    log.warn("credentials", `Access token expired; last renewal failed, next attempt in ${Math.ceil(decision.retryInMs / ONE_SECOND_MS)}s`);
  } else {
    log.debug("credentials", "Access token expired; renewal given up for this process");
  }
  return false;
}

function describeExpiry(expiresMs: number | null): string {
  return expiresMs === null ? "(no usable expiry)" : `at ${new Date(expiresMs).toISOString()}`;
}

async function renewExpired(context: RefreshContext, expiresMs: number | null): Promise<boolean> {
  if (!canAttemptRenewal(context)) return false;
  log.warn("credentials", `Access token expired ${describeExpiry(expiresMs)}, renewing it through the claude CLI...`);
  const result = await renewAndRereadOrFailed(context);
  // Nothing was launched, so it is not an attempt: earlier failures and their wait stand as they are.
  if (result === "blocked") return false;
  context.history = recordRenewal(context.history, result === "renewed", context.refreshIo.nowMs());
  if (result === "failed" && renewalDecision(context.history, context.refreshIo.nowMs()).kind === "exhausted") {
    log.error("credentials", `Token renewal failed ${context.history.consecutiveFailures} times in a row; not trying again. ${RELOGIN_HINT}`);
  }
  return result === "renewed";
}

async function judgeCredentials(context: RefreshContext, credentials: string): Promise<boolean> {
  const verdict = classifyCredentials(credentials, context.refreshIo.nowMs());
  if (verdict.kind === "unusable") {
    log.error("credentials", `${context.refreshIo.storeName} credentials cannot be renewed (${verdict.reason}). ${RELOGIN_HINT}`);
    return false;
  }
  if (verdict.kind === "expired") return renewExpired(context, verdict.expiresMs);
  // A valid token means the user logged in again, so earlier failures no longer apply.
  context.history = NO_RENEWAL_FAILURES;
  log.info("credentials", `Access token is valid, expires at ${new Date(verdict.expiresMs).toISOString()}`);
  return true;
}

async function refreshOnce(context: RefreshContext): Promise<boolean> {
  try {
    const credentials = await context.refreshIo.readCredentials();
    if (!credentials) {
      log.error("credentials", `No credentials found in ${context.refreshIo.storeName}`);
      return false;
    }
    return await judgeCredentials(context, credentials);
  } catch (err) {
    log.error("credentials", `Failed to refresh credentials from ${context.refreshIo.storeName}`, {
      error: String(err),
    });
    return false;
  }
}

/** A refresh function with its own renewal history. The history is in-process
 *  only: a restart starts over, which the dedicated startup exit code keeps
 *  `yarn dev` from doing in a loop. Concurrent calls join one refresh, so they
 *  cannot each launch a billed renewal before a failure is recorded. */
export function createCredentialsRefresher(refreshIo: CredentialsRefreshIo): () => Promise<boolean> {
  const context: RefreshContext = { refreshIo, history: NO_RENEWAL_FAILURES };
  return makeSharedRun(() => refreshOnce(context));
}
