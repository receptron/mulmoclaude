// Where the browser key lives and what a pairing link looks like (#3855).
// Shared by the server, the dev server and the npm launcher, which opens the
// link once the server answers.
//
// Plain `.mjs` for the same reason as `port.mjs`: the npm launcher boots before
// tsx. Sibling `browser-key.d.mts` carries the type declarations.
import { randomBytes } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

export const PAIRING_QUERY_PARAM = "pair";
// A single-use pairing code the desktop launcher hands the server it spawns, so
// its progress page (a 0600 file) carries that code rather than the lasting key.
export const LAUNCH_PAIR_CODE_VAR = "MULMOCLAUDE_LAUNCH_PAIR_CODE";

const BROWSER_KEY_BYTES = 32;
const BROWSER_KEY_RE = /^[0-9a-f]{64}$/;
const OWNER_ONLY_MODE = 0o600;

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

// Written in full to a sibling first and published with `link`, which fails if
// the file exists: a second process starting at the same moment then reads the
// winner's complete key, never an empty file the winner has yet to fill.
/** @param {string} filePath */
function publishNewKey(filePath) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const draft = `${filePath}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(draft, newPairingSecret(), { mode: OWNER_ONLY_MODE, flag: "wx" });
  try {
    linkSync(draft, filePath);
  } catch (err) {
    if (!(err instanceof Error && "code" in err && err.code === "EEXIST")) throw err;
  } finally {
    rmSync(draft, { force: true });
  }
}

/**
 * The browser key, created on first use. Throws (with the path) when it can
 * neither be read nor created; a file holding anything else is left alone.
 * @param {string} filePath
 * @returns {string}
 */
export function readOrCreateBrowserKey(filePath) {
  const existing = readBrowserKey(filePath);
  if (existing !== null) return existing;
  publishNewKey(filePath);
  const created = readBrowserKey(filePath);
  if (created === null) throw new Error(`browser key at ${filePath} is unreadable or malformed`);
  return created;
}

/** A fresh value for a browser key or a launch pairing code. */
export function newPairingSecret() {
  return randomBytes(BROWSER_KEY_BYTES).toString("hex");
}

/**
 * The launch pairing code from `env`, removed from it so nothing the server
 * spawns inherits it; null when absent or malformed.
 * @param {Record<string, string | undefined>} env
 * @returns {string | null}
 */
export function takeLaunchPairCode(env) {
  const code = env[LAUNCH_PAIR_CODE_VAR];
  Reflect.deleteProperty(env, LAUNCH_PAIR_CODE_VAR);
  return typeof code === "string" && BROWSER_KEY_RE.test(code) ? code : null;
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
