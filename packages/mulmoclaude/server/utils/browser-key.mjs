// Where the browser key lives and what a pairing link looks like (#3855).
// Shared by the server, the dev server and the npm launcher, which opens the
// link once the server answers.
//
// Plain `.mjs` for the same reason as `port.mjs`: the npm launcher boots before
// tsx. Sibling `browser-key.d.mts` carries the type declarations.
import { readFileSync } from "node:fs";
import path from "node:path";

export const PAIRING_QUERY_PARAM = "pair";

const BROWSER_KEY_RE = /^[0-9a-f]{64}$/;

/** @param {string} home */
export function browserKeyPath(home) {
  return path.join(home, ".mulmoclaude", "browser-key");
}

/**
 * The key in the file, or null when it is missing or malformed.
 * @param {string} filePath
 * @returns {string | null}
 */
export function readBrowserKey(filePath) {
  try {
    const content = readFileSync(filePath, "utf-8").trim();
    return BROWSER_KEY_RE.test(content) ? content : null;
  } catch {
    return null;
  }
}

/**
 * @param {string} origin
 * @param {string} browserKey
 */
export function pairingUrl(origin, browserKey) {
  return `${origin}/?${PAIRING_QUERY_PARAM}=${encodeURIComponent(browserKey)}`;
}

/**
 * The link the launcher opens: the pairing link when the server has written a
 * key, the bare origin otherwise.
 * @param {string} origin
 * @param {string} home
 */
export function launchUrl(origin, home) {
  const browserKey = readBrowserKey(browserKeyPath(home));
  return browserKey === null ? origin : pairingUrl(origin, browserKey);
}
