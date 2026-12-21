// A path the host names inside the workspace must also LEAD inside it. Code in the Docker sandbox can replace
// any folder of the workspace with a link, and the host follows links the sandbox cannot. A host that runs a
// sandbox configures the boundary once; with none configured every path is left as it is.

import { lstatSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { isInsideRoot, isWithinRoot, realpathSyncOrNull } from "./containment.js";
import { foldsDifferently } from "./spelledPath.js";

const PATH_SEPARATORS = path.sep === "\\" ? /[\\/]/ : /\//;
// Folding `..` on paper can name another file than the filesystem reaches through a link, so such a spelling is not guessed at.
const FOLDED_SPELLING = "its path goes back through a name (`..`) or names no file; pass it resolved";

export interface WorkspaceBoundary {
  root: string;
  /** Asked on every call: whether the agent is sandboxed is only known once Docker has been probed. */
  enforced: () => boolean;
}

// Keyed on globalThis because core is built as separate ESM and CJS bundles, and each would hold its own copy.
const BOUNDARY_KEY = Symbol.for("@mulmoclaude/core/workspace-boundary");

const isBoundary = (value: unknown): value is WorkspaceBoundary =>
  typeof value === "object" &&
  value !== null &&
  "root" in value &&
  typeof value.root === "string" &&
  "enforced" in value &&
  typeof value.enforced === "function";

export function configureWorkspaceBoundary(boundary: WorkspaceBoundary | null): void {
  Reflect.set(globalThis, BOUNDARY_KEY, boundary);
}

function enforcedRoot(): string | null {
  const boundary: unknown = Reflect.get(globalThis, BOUNDARY_KEY);
  return isBoundary(boundary) && boundary.enforced() ? path.resolve(boundary.root) : null;
}

export class WorkspaceEscapeError extends Error {
  constructor(absPath: string, reason = "it leads outside the workspace") {
    super(`refusing to change ${absPath}: ${reason}`);
    this.name = "WorkspaceEscapeError";
  }
}

/** By name, not `instanceof`: core's separately built entries each carry their own copy of the class. */
export const isWorkspaceEscapeError = (err: unknown): boolean => err instanceof Error && err.name === "WorkspaceEscapeError";

/** True when `resolve` is refused. A caller that changes several places asks about all of them before the first change. */
export function leadsOutsideWorkspace(resolve: () => unknown): boolean {
  try {
    resolve();
    return false;
  } catch (err) {
    if (!isWorkspaceEscapeError(err)) throw err;
    return true;
  }
}

/** An entry named inside the workspace, with the folder it really sits in. */
export interface WorkspaceEntry {
  rootReal: string;
  /** Null while the folder does not exist; every ancestor that does is inside. */
  parentReal: string | null;
  /** Relative to `rootReal`. */
  relative: string;
}

function relativeToRoot(root: string, rootReal: string, absPath: string): string | null {
  const base = [root, rootReal].find((candidate) => isWithinRoot(candidate, absPath));
  return base === undefined ? null : path.relative(base, absPath);
}

const isPresent = (absPath: string): boolean => lstatSync(absPath, { throwIfNoEntry: false }) !== undefined;

/** Null when the closest name present does not resolve: a dangling link would be followed once its target appears. */
export function closestExistingReal(absDir: string): string | null {
  const real = realpathSyncOrNull(absDir);
  const parent = path.dirname(absDir);
  return real !== null || parent === absDir || isPresent(absDir) ? real : closestExistingReal(parent);
}

/** True when `inner` — or, while it does not exist, the closest folder above it that does — really lies within `tree`, so
 *  removing or replacing `tree` would take it too. */
export function liesWithin(tree: string, inner: string): boolean {
  const treeReal = realpathSyncOrNull(tree);
  // A tree that is not there holds nothing; asking where `inner` leads could only fail.
  if (treeReal === null) return false;
  const innerReal = closestExistingReal(path.resolve(inner));
  return innerReal !== null && isWithinRoot(treeReal, innerReal);
}

const REACHED_THROUGH_LINK = "it is reached through a link while folders before it are removed";

/** True when a folder on the way from `root` to `target`'s folder is a link. */
function reachedThroughLink(root: string, target: string): boolean {
  const steps = path
    .relative(root, path.dirname(target))
    .split(path.sep)
    .filter((step) => step !== "" && step !== ".");
  return steps.some((_step, index) => lstatSync(path.join(root, ...steps.slice(0, index + 1)), { throwIfNoEntry: false })?.isSymbolicLink() === true);
}

/** Throws, while the rule is enforced, when a path removed after another in `order` is reached through a link: removing an
 *  earlier one can take where that link leads, or the link itself, and the removal would stop half done. A link is refused
 *  rather than followed, so some safe layouts are refused too. */
export function assertRemovableInOrder(order: readonly string[]): void {
  const root = enforcedRoot();
  if (root === null) return;
  order.slice(1).forEach((target) => {
    if (reachedThroughLink(root, path.resolve(target))) throw new WorkspaceEscapeError(path.resolve(target), REACHED_THROUGH_LINK);
  });
}

/** True when the folder holds a link anywhere beneath it; false when there is no folder. */
export function holdsLink(dir: string): boolean {
  const found = lstatSync(dir, { throwIfNoEntry: false });
  if (found === undefined) return false;
  if (found.isSymbolicLink() && realpathSyncOrNull(dir) === null) return true;
  if (statSync(dir).isDirectory() === false) return false;
  return readdirSync(dir, { recursive: true, withFileTypes: true }).some((entry) => entry.isSymbolicLink());
}

/** Null when the path is not the boundary's business: none enforced, a path outside the workspace, or the workspace
 *  folder itself. Throws when the entry's folder leads outside. The entry may itself be a link: replacing or removing
 *  one does not touch its target. */
export function workspaceEntry(filePath: string): WorkspaceEntry | null {
  const root = enforcedRoot();
  if (root === null) return null;
  const absPath = path.resolve(filePath);
  const rootReal = realpathSyncOrNull(root);
  if (rootReal === null) {
    if (isWithinRoot(root, absPath)) throw new WorkspaceEscapeError(absPath);
    return null;
  }
  const relative = relativeToRoot(root, rootReal, absPath);
  if (relative === null) return null;
  if (foldsDifferently(filePath, PATH_SEPARATORS)) throw new WorkspaceEscapeError(absPath, FOLDED_SPELLING);
  if (relative === "") return null;
  const parent = path.join(rootReal, path.dirname(relative));
  const existing = closestExistingReal(parent);
  if (existing === null || !isInsideRoot(rootReal, existing)) throw new WorkspaceEscapeError(absPath);
  return { rootReal, parentReal: realpathSyncOrNull(parent), relative };
}

/** `workspaceEntryPath` for a folder about to be created or filled: the folder itself must lead inside as well, so one that is
 *  a link out, or a link to nothing, is refused. */
export function workspaceFolderPath(dir: string): string {
  // Joined as spelled: `path.join` would fold a `..` before the check could see it.
  const probe = `${dir}${path.sep}entry`;
  const covered = workspaceEntryPath(probe);
  return covered === probe ? dir : path.dirname(covered);
}

/** The path to hand to `unlink` / `rm` / `rename` for an entry named inside the workspace: the same entry with
 *  the links in its folder already followed and checked. Any other path comes back unchanged. Check-then-use: a folder
 *  swapped for a link after this returns is followed only if it is one of the real folders just named. */
export function workspaceEntryPath(filePath: string): string {
  const entry = workspaceEntry(filePath);
  if (entry === null) return filePath;
  return entry.parentReal === null ? path.join(entry.rootReal, entry.relative) : path.join(entry.parentReal, path.basename(entry.relative));
}
