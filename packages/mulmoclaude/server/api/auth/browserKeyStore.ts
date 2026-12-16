// The browser key on disk (#3855): `~/.mulmoclaude/browser-key`, outside the
// workspace the sandbox mounts. Kept across restarts so a paired browser stays
// paired. The launcher reads the same file to open its pairing link.

import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { browserKeyPath as browserKeyPathIn, readBrowserKey } from "../../utils/browser-key.mjs";

const BROWSER_KEY_BYTES = 32;

export const browserKeyPath = (home: string = homedir()): string => browserKeyPathIn(home);

// `wx`, so of two processes creating it at once (server and dev server) one
// wins and the other reads the winner's key, rather than each pairing to its own.
function createKey(filePath: string): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  try {
    writeFileSync(filePath, randomBytes(BROWSER_KEY_BYTES).toString("hex"), { mode: 0o600, flag: "wx" });
  } catch (err) {
    if (!(err instanceof Error && "code" in err && err.code === "EEXIST")) throw err;
  }
}

/** The browser key, created on first use. Throws (with the path) when it can
 *  neither be read nor created; a file holding anything else is left alone. */
export function readOrCreateBrowserKey(filePath: string = browserKeyPath()): string {
  const existing = readBrowserKey(filePath);
  if (existing !== null) return existing;
  createKey(filePath);
  const created = readBrowserKey(filePath);
  if (created === null) throw new Error(`browser key at ${filePath} is unreadable or malformed`);
  return created;
}
