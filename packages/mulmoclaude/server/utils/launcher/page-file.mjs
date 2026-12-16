// The launcher's browser pages are files the browser opens, one per launch: a
// fixed name would let two launches close together replace each other's page
// before the first browser has read it.

import { randomBytes } from "node:crypto";
import { closeSync, lstatSync, mkdirSync, openSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OWNER_ONLY_MODE = 0o600;
const PAGE_ID_BYTES = 8;
// The launcher runs before tsx, so it cannot import `utils/time.ts`; a test pins this to its ONE_DAY_MS.
export const STALE_PAGE_AGE_MS = 86_400_000;

// Exactly the names `publishPage` produces: the old fixed names are left alone,
// since an older launcher may be writing one at this moment.
const PAGE_FILE = new RegExp(`^mulmoclaude-(?:starting|error)-[0-9a-f]{${PAGE_ID_BYTES * 2}}\\.html$`);

/** `mulmoclaude-<kind>-<id>.html`. */
export function launcherPageName(kind, launchId) {
  return `mulmoclaude-${kind}-${launchId}.html`;
}

/** Launcher pages (regular files only) last written before `now_ms - maxAge_ms`. */
export function stalePageNames(entries, now_ms, maxAge_ms = STALE_PAGE_AGE_MS) {
  return entries
    .filter(({ name, isFile }) => isFile && PAGE_FILE.test(name))
    .filter(({ mtimeMs }) => now_ms - mtimeMs > maxAge_ms)
    .map(({ name }) => name);
}

function entryOf(dir, name) {
  try {
    const stats = lstatSync(join(dir, name));
    return [{ name, isFile: stats.isFile(), mtimeMs: stats.mtimeMs }];
  } catch {
    return [];
  }
}

function listDir(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

function removeQuietly(path, remove = rmSync) {
  try {
    remove(path, { force: true });
  } catch {
    /* left for a later sweep */
  }
}

/** Best effort: a page left behind costs only disk, so nothing here stops a launch. */
export function removeStalePages(dir, now_ms = Date.now(), remove = rmSync) {
  const candidates = listDir(dir).filter((name) => PAGE_FILE.test(name));
  stalePageNames(
    candidates.flatMap((name) => entryOf(dir, name)),
    now_ms,
  ).forEach((name) => removeQuietly(join(dir, name), remove));
}

function closeQuietly(descriptor) {
  try {
    closeSync(descriptor);
  } catch {
    /* the write error is the one to report */
  }
}

const newLaunchId = () => randomBytes(PAGE_ID_BYTES).toString("hex");

// `writeFileSync` on a descriptor keeps writing until every byte is down, where
// one `writeSync` may stop short and hand the browser half a page.
function writeOpened(descriptor, path, content, write) {
  try {
    write(descriptor, content);
  } catch (err) {
    closeQuietly(descriptor);
    removeQuietly(path);
    throw err;
  }
  closeSync(descriptor);
}

/** Write `html` as a new page of `kind` under `dir` and return its path. The
 *  name is new and random and nothing opens it before this returns, so no
 *  reader sees it half written. 0600 on POSIX; on Windows the directory's ACL
 *  decides. A name already taken fails with EEXIST and is left untouched. */
export function publishPage(dir, kind, html, { launchId = newLaunchId(), write = writeFileSync } = {}) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, launcherPageName(kind, launchId));
  writeOpened(openSync(path, "wx", OWNER_ONLY_MODE), path, html, write);
  return path;
}
