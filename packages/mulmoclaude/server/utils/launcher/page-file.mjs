// The launcher's browser pages are files the browser opens, one per launch: a
// fixed name would let two launches close together replace each other's page
// before the first browser has read it.

import { randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OWNER_ONLY_MODE = 0o600;
const PAGE_ID_BYTES = 8;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const STALE_PAGE_AGE_MS = MS_PER_DAY;

const PAGE_FILE = /^mulmoclaude-(?:starting|error)-[0-9a-f]+\.html$/;
// The fixed names older launchers wrote.
const LEGACY_PAGE_FILES = new Set(["mulmoclaude-starting.html", "mulmoclaude-error.html"]);
const DRAFT_FILE = /^mulmoclaude-(?:starting|error)-[0-9a-f]+\.html\.[0-9a-f]+\.tmp$/;

/** `mulmoclaude-<kind>-<id>.html`. */
export function launcherPageName(kind, launchId) {
  return `mulmoclaude-${kind}-${launchId}.html`;
}

/** Names of launcher pages and abandoned drafts last written before `now_ms - maxAge_ms`. */
export function stalePageNames(entries, now_ms, maxAge_ms = STALE_PAGE_AGE_MS) {
  return entries
    .filter(({ name }) => PAGE_FILE.test(name) || LEGACY_PAGE_FILES.has(name) || DRAFT_FILE.test(name))
    .filter(({ mtimeMs }) => now_ms - mtimeMs > maxAge_ms)
    .map(({ name }) => name);
}

function pageEntries(dir) {
  return readdirSync(dir).flatMap((name) => {
    try {
      return [{ name, mtimeMs: statSync(join(dir, name)).mtimeMs }];
    } catch {
      return [];
    }
  });
}

/** Best effort: a page left behind costs only disk, so a failure here never stops a launch. */
export function removeStalePages(dir, now_ms = Date.now()) {
  try {
    stalePageNames(pageEntries(dir), now_ms).forEach((name) => rmSync(join(dir, name), { force: true }));
  } catch {
    /* the directory may not exist yet */
  }
}

/** Write `html` as a new page of `kind` under `dir` (0600, published whole) and return its path. */
export function publishPage(dir, kind, html) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, launcherPageName(kind, randomBytes(PAGE_ID_BYTES).toString("hex")));
  const draft = `${path}.${randomBytes(PAGE_ID_BYTES).toString("hex")}.tmp`;
  writeFileSync(draft, html, { mode: OWNER_ONLY_MODE, flag: "wx" });
  try {
    renameSync(draft, path);
  } finally {
    rmSync(draft, { force: true });
  }
  return path;
}
