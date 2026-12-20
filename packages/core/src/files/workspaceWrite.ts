// File contents across the workspace boundary. For a path the boundary covers, a write, append, create or copy is proved
// to land inside the workspace, and a copy's source to come from inside it, the bytes going a piece at a time; a path it does
// not cover gets the plain `node:fs` call, and a copy only when neither end is covered.

import {
  closeSync,
  constants,
  copyFileSync,
  fchmodSync,
  ftruncateSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  promises,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import type { BigIntStats } from "node:fs";
import path from "node:path";
import { renameSyncWithWindowsRetry } from "./rename.js";
import { stagingNameFor } from "./stagingName.js";
import { isInsideRoot, realpathSyncOrNull } from "./containment.js";
import { appendFileVerifiedInScope, createFileVerifiedInScope, writeFileVerifiedInScope, type VerifiedContent, type VerifiedScope } from "./verified.js";
import {
  openFileWithinRoot,
  openFileWithinRootSync,
  readBytesWithinRoot,
  readBytesWithinRootSync,
  textOfBytes,
  type FileBytes,
  type OpenedDescriptor,
  type OpenedFile,
} from "./withinRoot.js";
import { copyDescriptorSync, copyHandle, isCopyFromDescriptor, type CopyFromDescriptor } from "./copyHandle.js";
import { workspaceEntry, WorkspaceEscapeError, type WorkspaceEntry } from "./workspaceBoundary.js";

const STAGING_FLAGS = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0);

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

/** `mode` is cut by the umask, as `open` does; `exactMode` is not, as a copy does. */
export interface Permissions {
  mode?: number | undefined;
  exactMode?: number | undefined;
}

/** False when the boundary does not cover the path, and nothing was written. */
export async function writeInsideWorkspace(filePath: string, content: VerifiedContent, permissions: Permissions = {}): Promise<boolean> {
  const target = await destination(filePath);
  if (target === null) return false;
  await writeFileVerifiedInScope(target.scope, target.dirReal, target.leaf, content, permissions);
  return true;
}

const sameFile = (left: BigIntStats, right: BigIntStats): boolean => left.dev === right.dev && left.ino === right.ino;

/** Proves the staging file just opened sits in the workspace now, before any byte is written to it. */
function assertStagingInside(filePath: string, stagingName: string, descriptor: number): void {
  const { dirReal } = destinationOf(filePath, workspaceEntry(filePath));
  const onDisk = lstatSync(path.join(dirReal, stagingName), { bigint: true, throwIfNoEntry: false });
  if (onDisk === undefined || !sameFile(onDisk, fstatSync(descriptor, { bigint: true }))) throw new WorkspaceEscapeError(filePath);
}

/** What a synchronous verified write puts in the file: bytes, or a copy of an opened file. */
type SyncContent = string | Uint8Array | CopyFromDescriptor;

function writeStagingSync(filePath: string, staging: string, content: SyncContent, { mode, exactMode }: Permissions): void {
  const descriptor = openSync(staging, STAGING_FLAGS, mode);
  try {
    assertStagingInside(filePath, path.basename(staging), descriptor);
    if (exactMode !== undefined) fchmodSync(descriptor, exactMode);
    if (isCopyFromDescriptor(content)) copyDescriptorSync(content.copyFromDescriptor, descriptor);
    else writeFileSync(descriptor, content);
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
export function writeInsideWorkspaceSync(filePath: string, content: SyncContent, permissions: Permissions = {}): boolean {
  const target = destinationSync(filePath);
  if (target === null) return false;
  const staging = path.join(target.dirReal, stagingNameFor(target.leaf));
  try {
    writeStagingSync(filePath, staging, content, permissions);
    renameSyncWithWindowsRetry(staging, path.join(target.dirReal, target.leaf));
  } catch (err) {
    removeQuietlySync(staging);
    throw err;
  }
  return true;
}

/** The file an append reaches: a link in the file's own place is followed, as `appendFile` does, when it leads inside. */
function appendTarget(filePath: string): string {
  const entry = workspaceEntry(filePath);
  if (entry === null) return filePath;
  const named = path.join(entry.rootReal, entry.relative);
  if (lstatSync(named, { throwIfNoEntry: false })?.isSymbolicLink() !== true) return filePath;
  const real = realpathSyncOrNull(named);
  // The workspace folder itself counts as inside, but is no file to append to.
  if (real === null || real === entry.rootReal || !isInsideRoot(entry.rootReal, real)) throw new WorkspaceEscapeError(filePath);
  return real;
}

/** Throws when `appendFileAtPath` would refuse this path. For a caller about to change several places, asked before the first. */
export function assertAppendableAtPath(filePath: string): void {
  const entry = workspaceEntry(appendTarget(filePath));
  if (entry === null) return;
  const present = lstatSync(path.join(entry.rootReal, entry.relative), { throwIfNoEntry: false });
  if (present !== undefined && !present.isFile()) throw new WorkspaceEscapeError(filePath);
}

/** `appendFile` for a path that may lie inside the workspace: there the folder is created, and a link out — in the folder
 *  or as the file itself — is refused. Any other path is a plain `appendFile`. */
export async function appendFileAtPath(filePath: string, content: string | Uint8Array): Promise<void> {
  const target = await destination(appendTarget(filePath));
  if (target === null) await promises.appendFile(filePath, content);
  else await appendFileVerifiedInScope(target.scope, target.dirReal, target.leaf, content);
}

/** Exclusive create (`EEXIST` when the name is taken, a link included) for a path that may lie inside the workspace. */
export async function createFileAtPath(filePath: string, content: string | Uint8Array): Promise<void> {
  const target = await destination(filePath);
  if (target === null) await promises.writeFile(filePath, content, { flag: "wx" });
  else await createFileVerifiedInScope(target.scope, target.dirReal, target.leaf, content);
}

/** `writeFile` for a path that may lie inside the workspace: there it is `writeFileAtomic`, anywhere else it stays a plain
 *  write in place, where the folder must exist. */
export async function writeFileAtPath(filePath: string, content: string | Uint8Array): Promise<void> {
  if (!(await writeInsideWorkspace(filePath, content))) await promises.writeFile(filePath, content);
}

interface InsideFile {
  rootReal: string;
  /** Null when it is missing. */
  real: string | null;
}

function insideFile(filePath: string): InsideFile | null {
  const entry = workspaceEntry(filePath);
  return entry === null ? null : { rootReal: entry.rootReal, real: realpathSyncOrNull(path.join(entry.rootReal, entry.relative)) };
}

function provenBytes(filePath: string, bytes: FileBytes | null): FileBytes {
  if (bytes === null) throw new Error(`cannot read ${filePath}: missing, not a regular file, or outside the workspace`);
  return bytes;
}

/** Null when the boundary does not cover the path; throws when it does and the file is missing or leads outside. */
async function readInsideWorkspace(filePath: string): Promise<FileBytes | null> {
  const file = insideFile(filePath);
  if (file === null) return null;
  return provenBytes(filePath, file.real === null ? null : await readBytesWithinRoot(file.rootReal, file.real));
}

function readInsideWorkspaceSync(filePath: string): FileBytes | null {
  const file = insideFile(filePath);
  if (file === null) return null;
  return provenBytes(filePath, file.real === null ? null : readBytesWithinRootSync(file.rootReal, file.real));
}

const textOf = (bytes: FileBytes): string => textOfBytes(bytes.content);

/** `readFile(filePath, "utf-8")` for text the host copies elsewhere in the workspace. */
export async function readTextAtPath(filePath: string): Promise<string> {
  const bytes = await readInsideWorkspace(filePath);
  return bytes === null ? promises.readFile(filePath, "utf-8") : textOf(bytes);
}

/** Sync twin of `readTextAtPath`. */
export function readTextAtPathSync(filePath: string): string {
  const bytes = readInsideWorkspaceSync(filePath);
  return bytes === null ? readFileSync(filePath, "utf-8") : textOf(bytes);
}

/** Null when the boundary does not cover the path; throws when it does and the file is missing or leads outside. */
async function openInsideWorkspace(filePath: string): Promise<OpenedFile | null> {
  const file = insideFile(filePath);
  if (file === null) return null;
  const opened = file.real === null ? null : await openFileWithinRoot(file.rootReal, file.real);
  if (opened === null) throw new Error(`cannot read ${filePath}: missing, not a regular file, or outside the workspace`);
  return opened;
}

function openInsideWorkspaceSync(filePath: string): OpenedDescriptor | null {
  const file = insideFile(filePath);
  if (file === null) return null;
  const opened = file.real === null ? null : openFileWithinRootSync(file.rootReal, file.real);
  if (opened === null) throw new Error(`cannot read ${filePath}: missing, not a regular file, or outside the workspace`);
  return opened;
}

async function openPlainFile(filePath: string): Promise<OpenedFile> {
  const handle = await promises.open(filePath, "r");
  try {
    return { handle, mode: (await handle.stat()).mode };
  } catch (err) {
    await handle.close();
    throw err;
  }
}

// Opened without truncating, as `copyFile` does not empty a destination that is the source under another name.
const PLAIN_DEST_FLAGS = constants.O_WRONLY | constants.O_CREAT;

async function copyToPlainFile(source: OpenedFile, dest: string): Promise<void> {
  const target = await promises.open(dest, PLAIN_DEST_FLAGS, source.mode);
  try {
    if (sameFile(await source.handle.stat({ bigint: true }), await target.stat({ bigint: true }))) return;
    await target.truncate(0);
    await copyHandle(source.handle, target);
    await target.chmod(source.mode);
  } finally {
    await target.close();
  }
}

/** `copyFile` where either end may lie inside the workspace. A link at `dest` inside it is replaced, not followed. The bytes
 *  go a piece at a time from the opened source, so a file of any size is copied. */
export async function copyFileAtPath(src: string, dest: string): Promise<void> {
  const inside = await openInsideWorkspace(src);
  if (inside === null && workspaceEntry(dest) === null) {
    await promises.copyFile(src, dest);
    return;
  }
  const source = inside ?? (await openPlainFile(src));
  try {
    if (await writeInsideWorkspace(dest, { copyFrom: source.handle }, { exactMode: source.mode })) return;
    await copyToPlainFile(source, dest);
  } finally {
    await source.handle.close();
  }
}

function openPlainFileSync(filePath: string): OpenedDescriptor {
  const descriptor = openSync(filePath, "r");
  try {
    return { descriptor, mode: fstatSync(descriptor).mode };
  } catch (err) {
    closeSync(descriptor);
    throw err;
  }
}

function copyToPlainFileSync(source: OpenedDescriptor, dest: string): void {
  const target = openSync(dest, PLAIN_DEST_FLAGS, source.mode);
  try {
    if (sameFile(fstatSync(source.descriptor, { bigint: true }), fstatSync(target, { bigint: true }))) return;
    ftruncateSync(target, 0);
    copyDescriptorSync(source.descriptor, target);
    fchmodSync(target, source.mode);
  } finally {
    closeSync(target);
  }
}

/** Sync twin of `copyFileAtPath`. */
export function copyFileAtPathSync(src: string, dest: string): void {
  const inside = openInsideWorkspaceSync(src);
  if (inside === null && workspaceEntry(dest) === null) {
    copyFileSync(src, dest);
    return;
  }
  const source = inside ?? openPlainFileSync(src);
  try {
    if (writeInsideWorkspaceSync(dest, { copyFromDescriptor: source.descriptor }, { exactMode: source.mode })) return;
    copyToPlainFileSync(source, dest);
  } finally {
    closeSync(source.descriptor);
  }
}
