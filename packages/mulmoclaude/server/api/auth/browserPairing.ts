// Which page loads may receive the owner token once the Docker sandbox is
// running (#3855). The sandbox reaches the host's loopback-bound server, and on
// Docker Desktop it arrives as a loopback peer with whatever `Host` it writes,
// so the #3627 checks alone hand it the token. A browser therefore has to prove
// it was paired: it holds a cookie carrying the browser key, which lives
// outside the workspace and which only the launcher's link delivers. Pure: the
// production handler and the dev server's Vite plugin pass in what they see.

import { isAuthorizedToken } from "@mulmoclaude/common/token-guard";
import { ONE_DAY_MS, ONE_SECOND_MS } from "../../utils/time.js";
import { PAIRING_QUERY_PARAM } from "../../utils/browser-key.mjs";

export const PAIRING_COOKIE_NAME = "mulmoclaude_pair";
// Browsers cap a cookie's lifetime at 400 days.
const PAIRING_COOKIE_MAX_AGE_DAYS = 400;
const PAIRING_COOKIE_MAX_AGE_S = Math.floor((PAIRING_COOKIE_MAX_AGE_DAYS * ONE_DAY_MS) / ONE_SECOND_MS);
// Only the path and query of the target matter; the origin is a placeholder.
const PLACEHOLDER_ORIGIN = "http://localhost";

export type PageAuthDecision =
  | { kind: "pair"; location: string; usedLaunchCode: boolean }
  | { kind: "serve"; embedToken: true }
  | { kind: "serve"; embedToken: false; reason: "handoff-refused" | "unpaired" };

export interface PageAuthInput {
  /** `decideOwnerTokenHandoff(...).ok` — the #3627 checks. */
  handoffOk: boolean;
  /** True while an agent may be running in the Docker sandbox. */
  pairingRequired: boolean;
  /** The request target as sent (`req.originalUrl` / `req.url`). */
  target: string | undefined;
  cookieHeader: string | undefined;
  /** Null when it could not be read or created: no browser is then paired. */
  browserKey: string | null;
  /** The desktop launcher's single-use code, accepted like the key until used. */
  launchCode: string | null;
}

function parseTarget(target: string | undefined): URL | null {
  if (typeof target !== "string" || !target.startsWith("/")) return null;
  try {
    return new URL(target, PLACEHOLDER_ORIGIN);
  } catch {
    return null;
  }
}

/** The value of one cookie in a `Cookie` header, or null. */
export function cookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (typeof cookieHeader !== "string") return null;
  const match = cookieHeader
    .split(";")
    .map((pair) => pair.trim())
    .find((pair) => pair.startsWith(`${name}=`));
  return match === undefined ? null : match.slice(name.length + 1);
}

// Where to send the browser once paired: the same page, without the key in
// the address bar or the history entry that follows. Leading slashes collapse
// to one: `/.//evil.example` parses to the path `//evil.example`, which as a
// `Location` would leave the origin.
function locationWithoutKey(url: URL): string {
  url.searchParams.delete(PAIRING_QUERY_PARAM);
  return `${url.pathname.replace(/^\/+/, "/")}${url.search}`;
}

function pairingRedirect(input: PageAuthInput): PageAuthDecision | null {
  const url = parseTarget(input.target);
  const offered = url?.searchParams.get(PAIRING_QUERY_PARAM) ?? null;
  if (url === null || offered === null || input.browserKey === null) return null;
  const usedLaunchCode = isAuthorizedToken(offered, input.launchCode);
  if (!usedLaunchCode && !isAuthorizedToken(offered, input.browserKey)) return null;
  return { kind: "pair", location: locationWithoutKey(url), usedLaunchCode };
}

export function decidePageAuth(input: PageAuthInput): PageAuthDecision {
  if (!input.handoffOk) return { kind: "serve", embedToken: false, reason: "handoff-refused" };
  const redirect = pairingRedirect(input);
  if (redirect !== null) return redirect;
  if (!input.pairingRequired) return { kind: "serve", embedToken: true };
  if (isAuthorizedToken(cookieValue(input.cookieHeader, PAIRING_COOKIE_NAME), input.browserKey)) return { kind: "serve", embedToken: true };
  return { kind: "serve", embedToken: false, reason: "unpaired" };
}

/** `Set-Cookie` for a paired browser. `Lax`, not `Strict`: a link to the app
 *  from another site must still open it signed in. Host-only, so every port on
 *  `localhost` shares it, as they share the browser key. */
export const pairingSetCookie = (browserKey: string): string =>
  `${PAIRING_COOKIE_NAME}=${browserKey}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${PAIRING_COOKIE_MAX_AGE_S}`;
