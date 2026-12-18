// File contents across the workspace boundary. For a path the boundary covers, a write, append, create or copy is proved
// to land inside the workspace, and a copy's source to come from inside it; any other path gets the plain `node:fs` call.

import {
  closeSync,
  constants,
  copyFileSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  promises,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import type { BigIntStats } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { renameSyncWithWindowsRetry } from "./rename.js";
import { realpathSyncOrNull } from "./containment.js";
import { appendFileVerifiedInScope, createFileVerifiedInScope, writeFileVerifiedInScope, type VerifiedScope } from "./verified.js";
import { readBytesWithinRootSync, type FileBytes } from "./withinRoot.js";
import { workspaceEntry, WorkspaceEscapeError, type WorkspaceEntry } from "./workspaceBoundary.js";

const STAGING_FLAGS = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0);
const STAGING_SUFFIX_BYTES = 6;

interface Destination {
  scope: VerifiedScope;
  dirReal: string;
  leaf: string;
}

const parentOf = (entry: WorkspaceEntry): string => path.join(entry.rootReal, path.dirname(entry.relative));

function destinationOf(filePath: string, entry: WorkspaceEntry | null): Destination {
  if (entry === null || entry.parentReal === null) throw new WorkspaceEscapeError(filePath);
  return { scope: { trustedReal: entry.rootReal, scopeWithinTrusted: "." }, dirReal: entry.parentReal, leaf: path.basename(entry.relative) };
}

/** Null when the boundary does not cover the path. Creates the folder, then looks again at where it leads. */
async function destination(filePath: string): Promise<Destination | null> {
  const entry = workspaceEntry(filePath);
  if (entry === null) return null;
  if (entry.parentReal !== null) return destinationOf(filePath, entry);
  await promises.mkdir(parentOf(entry), { recursive: true });
  return destinationOf(filePath, workspaceEntry(filePath));
}

function destinationSync(filePath: string): Destination | null {
  const entry = workspaceEntry(filePath);
  if (entry === null) return null;
  if (entry.parentReal !== null) return destinationOf(filePath, entry);
  mkdirSync(parentOf(entry), { recursive: true });
  return destinationOf(filePath, workspaceEntry(filePath));
}

/** False when the boundary does not cover the path, and nothing was written. */
export async function writeInsideWorkspace(filePath: string, content: string | Uint8Array, mode: number | undefined): Promise<boolean> {
  const target = await destination(filePath);
  if (target === null) return false;
  await writeFileVerifiedInScope(target.scope, target.dirReal, target.leaf, content, { mode });
  return true;
}

const sameFile = (left: BigIntStats, right: BigIntStats): boolean => left.dev === right.dev && left.ino === right.ino;

/** Proves the staging file just opened sits in the workspace now, before any byte is written to it. */
function assertStagingInside(filePath: string, stagingName: string, descriptor: number): void {
  const { dirReal } = destinationOf(filePath, workspaceEntry(filePath));
  const onDisk = lstatSync(path.join(dirReal, stagingName), { bigint: true, throwIfNoEntry: false });
  if (onDisk === undefined || !sameFile(onDisk, fstatSync(descriptor, { bigint: true }))) throw new WorkspaceEscapeError(filePath);
}

function writeStagingSync(filePath: string, staging: string, content: string | Uint8Array, mode: number | undefined): void {
  const descriptor = openSync(staging, STAGING_FLAGS, mode);
  try {
    assertStagingInside(filePath, path.basename(staging), descriptor);
    writeFileSync(descriptor, content);
  } finally {
    closeSync(descriptor);
  }
}

function removeQuietlySync(absPath: string): void {
  try {
    unlinkSync(absPath);
  } catch {
    // best-effort cleanup
  }
}

/** Sync twin of `writeInsideWorkspace`. */
export function writeInsideWorkspaceSync(filePath: string, content: string | Uint8Array, mode: number | undefined): boolean {
  const target = destinationSync(filePath);
  if (target === null) return false;
  const staging = path.join(target.dirReal, `${target.leaf}.${randomBytes(STAGING_SUFFIX_BYTES).toString("hex")}.tmp`);
  try {
    writeStagingSync(filePath, staging, content, mode);
    renameSyncWithWindowsRetry(staging, path.join(target.dirReal, target.leaf));
  } catch (err) {
    removeQuietlySync(staging);
    throw err;
  }
  return true;
}

/** `appendFile` for a path that may lie inside the workspace: there the folder is created, and a link out — in the folder
 *  or as the file itself — is refused. Any other path is a plain `appendFile`. */
export async function appendFileAtPath(filePath: string, content: string | Uint8Array): Promise<void> {
  const target = await destination(filePath);
  if (target === null) await promises.appendFile(filePath, content);
  else await appendFileVerifiedInScope(target.scope, target.dirReal, target.leaf, content);
}

/** Exclusive create (`EEXIST` when the name is taken, a link included) for a path that may lie inside the workspace. */
export async function createFileAtPath(filePath: string, content: string | Uint8Array): Promise<void> {
  const target = await destination(filePath);
  if (target === null) await promises.writeFile(filePath, content, { flag: "wx" });
  else await createFileVerifiedInScope(target.scope, target.dirReal, target.leaf, content);
}

/** Null when the boundary does not cover the path; throws when it does and the file is missing or leads outside. */
function readInsideWorkspace(filePath: string): FileBytes | null {
  const entry = workspaceEntry(filePath);
  if (entry === null) return null;
  const real = realpathSyncOrNull(path.join(entry.rootReal, entry.relative));
  const bytes = real === null ? null : readBytesWithinRootSync(entry.rootReal, real);
  if (bytes === null) throw new Error(`cannot read ${filePath}: missing, not a regular file, or outside the workspace`);
  return bytes;
}

/** `readFileSync(filePath, "utf-8")` for text the host copies elsewhere in the workspace. */
export function readTextAtPathSync(filePath: string): string {
  const bytes = readInsideWorkspace(filePath);
  return bytes === null ? readFileSync(filePath, "utf-8") : Buffer.from(bytes.content).toString("utf-8");
}

/** `copyFileSync` where either end may lie inside the workspace. A link at `dest` is replaced, not followed. */
export function copyFileAtPathSync(src: string, dest: string): void {
  const inside = readInsideWorkspace(src);
  if (inside === null && workspaceEntry(dest) === null) {
    copyFileSync(src, dest);
    return;
  }
  const { content, mode } = inside ?? { content: readFileSync(src), mode: statSync(src).mode };
  if (!writeInsideWorkspaceSync(dest, content, mode)) writeFileSync(dest, content, { mode });
}
