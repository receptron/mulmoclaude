// Scoped FileOps: a lexical check on the plugin-supplied path, then a realpath check so a
// symlink inside the scope root cannot lead out of it. Contents (read / readBytes / write) also
// survive a path swapped mid-call; stat / exists / readDir / unlink stay check-then-use
// (plans/fix-3573-verified-open.md).

import path from "node:path";
import { mkdir, readdir, realpath, stat as fsStat, unlink as fsUnlink } from "node:fs/promises";
import { WriteConflictError, type FileOps, type WriteExpectation } from "gui-chat-protocol";
import {
  openVerifiedWithinScope,
  realpathIfPresent,
  resolveExistingWithinRoot,
  scopeRealpath,
  writeFileVerifiedInScope,
  type VerifiedScope,
} from "@mulmoclaude/core/files";
import { isEnoent, resolveWriteWithinRoot } from "../utils/files/safe.js";
import { withDirectoryLock } from "../utils/files/directory-lock.js";
import { ensureInsideBase } from "@mulmoclaude/core/runtime-plugins";
import { assertStoredAsExpected, sha256Of } from "./conditional-write.js";

// ─────────────────────────────────────────────────────────────────────
// Path normalisation contract (see plans/done/feat-plugin-runtime-extensions-1110.md)
//
//   1. Replace `\` with `/` (Windows path.join leak repair).
//   2. `path.posix.normalize` (folds `..`, `.`, `//`).
//   3. Reject if the normalised form starts with `..`, `/` or a
//      drive letter (would escape the scope root or be absolute).
//   4. `path.join(scopeRoot, ...segments)` — platform-aware join so
//      the returned absolute path uses the host OS separator
//      (backslashes on Windows, forward slashes on POSIX). Critical
//      for `ensureInsideBase` to accept the result.
//
// Plugin authors should never need `node:path`; the platform meets
// them where they are even if they mis-import it on Windows.
// ─────────────────────────────────────────────────────────────────────

/** Resolve a plugin-supplied path to an absolute path inside the
 *  plugin's scope root. Throws on traversal. Lexical only — symlinks
 *  are checked by the FileOps below. Exported for tests. */
const WINDOWS_DRIVE_RE = /^[a-zA-Z]:/;

export function normalizePluginPath(scopeRoot: string, rel: string): string {
  const slashed = rel.replace(/\\/g, "/");
  const normalised = path.posix.normalize(slashed);
  // `path.posix.normalize` produces `..` alone if the input is `..` itself, hence the equality branch.
  if (normalised === ".." || normalised.startsWith("../") || normalised.startsWith("/") || WINDOWS_DRIVE_RE.test(normalised)) {
    throw new Error(`path escapes plugin scope: ${rel}`);
  }
  const segments = normalised === "." ? [] : normalised.split("/");
  const absolute = path.join(scopeRoot, ...segments);
  // Defence in depth so a future change to the lexical step cannot silently regress.
  if (!ensureInsideBase(absolute, scopeRoot)) {
    throw new Error(`path escapes plugin scope: ${rel}`);
  }
  return absolute;
}

/** The lexically checked path, relative to the scope root in host-native form ("" for the root). */
const scopeRelative = (scopeRoot: string, rel: string): string => path.relative(scopeRoot, normalizePluginPath(scopeRoot, rel));

/** An escape reads as a missing file, so callers that treat ENOENT as "not there" stay closed. */
const notInScope = (rel: string): Error & { code: string } => Object.assign(new Error(`not inside the scope: ${rel}`), { code: "ENOENT" });

/** `root` is where the plugin's files live; `trustedRoot` (the workspace) is the anchor it must stay inside,
 *  so a scope folder that is itself replaced by a symlink cannot carry the whole scope out. */
export interface FileScope {
  root: string;
  trustedRoot: string;
}

const scopeWithinTrusted = (scope: FileScope): string => path.relative(scope.trustedRoot, scope.root);

const verifiedScopeOf = async (scope: FileScope): Promise<VerifiedScope | null> => {
  const trustedReal = await realpathIfPresent(scope.trustedRoot);
  return trustedReal === null ? null : { trustedReal, scopeWithinTrusted: scopeWithinTrusted(scope) };
};

/** The scope root's realpath when it exists inside the trusted root; null when absent or led outside. */
const scopeRootIfPresent = async (scope: FileScope): Promise<string | null> => {
  const verified = await verifiedScopeOf(scope);
  return verified === null ? null : scopeRealpath(verified);
};

// Only a write creates the scope root; a read-only call against an absent root sees "missing".
const createScopeRoot = async (scope: FileScope): Promise<string> => {
  const trustedReal = await realpath(scope.trustedRoot);
  const target = await resolveWriteWithinRoot(trustedReal, scopeWithinTrusted(scope));
  if (target !== null) await mkdir(target, { recursive: true });
  const rootReal = target === null ? null : await scopeRootIfPresent(scope);
  if (rootReal === null) throw new Error(`refusing to write: the scope root ${scope.root} leads outside ${scope.trustedRoot}`);
  return rootReal;
};

const existingPath = async (scope: FileScope, rel: string): Promise<string | null> => {
  const relative = scopeRelative(scope.root, rel);
  const rootReal = await scopeRootIfPresent(scope);
  return rootReal === null ? null : resolveExistingWithinRoot(rootReal, relative);
};

const requireExisting = async (scope: FileScope, rel: string): Promise<string> => {
  const resolved = await existingPath(scope, rel);
  if (resolved === null) throw notInScope(rel);
  return resolved;
};

const readVerified = async (scope: FileScope, rel: string): Promise<Buffer> => {
  const relative = scopeRelative(scope.root, rel);
  const verified = await verifiedScopeOf(scope);
  const handle = verified === null ? null : await openVerifiedWithinScope(verified, relative);
  if (handle === null) throw notInScope(rel);
  try {
    return await handle.readFile();
  } finally {
    await handle.close();
  }
};

/** The path with its parent resolved and its last name kept, so a link there is the link itself. Null when the parent is missing or
 *  outside; nothing is created. */
const targetInExistingFolder = async (scope: FileScope, rel: string): Promise<string | null> => {
  const relative = scopeRelative(scope.root, rel);
  const rootReal = await scopeRootIfPresent(scope);
  if (rootReal === null) return null;
  if (relative === "") return rootReal;
  const parentReal = await resolveExistingWithinRoot(rootReal, path.dirname(relative));
  return parentReal === null ? null : path.join(parentReal, path.basename(relative));
};

/** `compare` throws to refuse the write; it runs with the directory's lock held. */
const replaceInTurn = async (scope: VerifiedScope, target: string, content: string | Uint8Array, compare?: () => Promise<void>): Promise<void> => {
  const directory = path.dirname(target);
  await withDirectoryLock(directory, async (assertHeld) => {
    await compare?.();
    await writeFileVerifiedInScope(scope, directory, path.basename(target), content, { beforeRename: assertHeld });
  });
};

const writeVerified = async (scope: FileScope, rel: string, content: string | Uint8Array, expect?: "absent"): Promise<void> => {
  const relative = scopeRelative(scope.root, rel);
  const rootReal = await createScopeRoot(scope);
  const target = await resolveWriteWithinRoot(rootReal, relative);
  const verified = await verifiedScopeOf(scope);
  if (target === null || verified === null) throw new Error(`refusing to write outside the scope: ${rel}`);
  await replaceInTurn(verified, target, content, expect && (() => assertStoredAsExpected({ scope: verified, target, rel }, expect)));
};

// Unlike writeVerified it makes no folders: a file that is not there is a conflict, and a conflict leaves nothing behind.
const replaceStored = async (scope: FileScope, rel: string, content: Uint8Array, expect: WriteExpectation): Promise<void> => {
  const target = await targetInExistingFolder(scope, rel);
  const verified = await verifiedScopeOf(scope);
  if (target === null || verified === null) throw new WriteConflictError(rel);
  await replaceInTurn(verified, target, content, () => assertStoredAsExpected({ scope: verified, target, rel }, expect));
};

const writeVerifiedIf = async (scope: FileScope, rel: string, content: string | Uint8Array, expect: WriteExpectation): Promise<{ sha256: string }> => {
  // Copied, so the hash returned is of the bytes written even if the caller reuses its buffer while this waits.
  const bytes = typeof content === "string" ? Buffer.from(content, "utf-8") : Buffer.from(content);
  await (expect === "absent" ? writeVerified(scope, rel, bytes, expect) : replaceStored(scope, rel, bytes, expect));
  return { sha256: sha256Of(bytes) };
};

const ignoreEnoent = async <T>(operation: () => Promise<T>, fallback: T): Promise<T> => {
  try {
    return await operation();
  } catch (err) {
    if (isEnoent(err)) return fallback;
    throw err;
  }
};

// unlink does not follow the leaf, so only the parent is confined: a link is removed, never its target.
const unlinkVerified = async (scope: FileScope, rel: string): Promise<void> => {
  const target = await targetInExistingFolder(scope, rel);
  if (target !== null) await ignoreEnoent(() => withDirectoryLock(path.dirname(target), () => fsUnlink(target)), undefined);
};

export function makeConfinedFileOps(scope: FileScope): FileOps {
  return {
    read: async (rel) => (await readVerified(scope, rel)).toString("utf-8"),
    readBytes: async (rel) => {
      const buf = await readVerified(scope, rel);
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    },
    write: async (rel, content) => writeVerified(scope, rel, content),
    writeIf: async (rel, content, expect) => writeVerifiedIf(scope, rel, content, expect),
    readDir: async (rel) => {
      const resolved = await existingPath(scope, rel);
      return resolved === null ? [] : ignoreEnoent(() => readdir(resolved), []);
    },
    stat: async (rel) => {
      const { mtimeMs, size } = await fsStat(await requireExisting(scope, rel));
      return { mtimeMs, size };
    },
    exists: async (rel) => (await existingPath(scope, rel)) !== null,
    unlink: async (rel) => unlinkVerified(scope, rel),
  };
}
