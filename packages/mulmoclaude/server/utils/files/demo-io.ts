// Writes the welcome's demo files into the workspace (#1037 A-5), never over anything already there and
// never outside the workspace:
// - missing folders are made one level at a time, each checked to be a real folder inside the workspace
//   before the next is made, so a link swapped in cannot get folders created at its far end;
// - each file is written whole to a temp sibling (verified inside the workspace), then linked to its
//   name, which fails if the name exists — a second click, or a file the user has, is left alone and
//   reported as skipped. A failed write leaves no half file behind for a retry to mistake for done.
import { constants } from "node:fs";
import { copyFile, link, lstat, mkdir, realpath, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { writeNewFileExclusive } from "./upload-io.js";
import { isErrorWithCode } from "../types.js";
import type { DemoFile } from "../../workspace/demo/demoFiles.js";
import { log } from "../../system/logger/index.js";
import { errorMessage } from "../errors.js";

export interface DemoSeedResult {
  created: string[];
  skipped: string[];
}

/** The absolute path of a workspace-relative demo path, or null when it would leave the workspace. */
export function demoFileTarget(workspaceReal: string, relativePath: string): string | null {
  const segments = relativePath.split("/");
  // A backslash is a separator on Windows, so it could smuggle a `..` past the `/` split.
  if (path.isAbsolute(relativePath) || relativePath.includes("\\")) return null;
  if (segments.some((segment) => segment === ".." || segment === "")) return null;
  return path.join(workspaceReal, ...segments);
}

const isInside = (child: string, root: string): boolean => {
  const relative = path.relative(root, child);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
};

const outside = (relativePath: string): Error => new Error(`demo file path leaves the workspace: ${relativePath}`);

/** Throws unless `dir` is a real folder (not a link) that resolves inside the workspace. */
async function assertFolderInside(workspaceReal: string, dir: string, relativePath: string): Promise<void> {
  const stat = await lstat(dir);
  if (!stat.isDirectory() || !isInside(await realpath(dir), workspaceReal)) throw outside(relativePath);
}

/** Makes each missing folder between the workspace and `dir`, checking every level before going deeper. */
async function makeFoldersInside(workspaceReal: string, dir: string, relativePath: string): Promise<void> {
  const levels = path.relative(workspaceReal, dir).split(path.sep).filter(Boolean);
  await levels.reduce(async (previous: Promise<string>, level) => {
    const current = path.join(await previous, level);
    await mkdir(current).catch((err: unknown) => {
      if (!(isErrorWithCode(err) && err.code === "EEXIST")) throw err;
    });
    await assertFolderInside(workspaceReal, current, relativePath);
    return current;
  }, Promise.resolve(workspaceReal));
}

/** Removes the temp file; a temp already gone is fine, any other failure is logged (the file is ours). */
async function removeTemp(file: string): Promise<void> {
  try {
    await unlink(file);
  } catch (err) {
    if (!(isErrorWithCode(err) && err.code === "ENOENT")) log.warn("welcome", "could not remove a demo temp file", { file, error: errorMessage(err) });
  }
}

// Filesystems without hard links answer one of these; an exclusive copy is the no-clobber fallback.
const NO_HARD_LINKS = new Set(["EPERM", "ENOTSUP", "EOPNOTSUPP", "ENOSYS"]);

/** Puts `temp`'s bytes at `target` only if `target` does not exist: a hard link, else an exclusive copy. */
async function placeWithoutClobber(temp: string, target: string): Promise<void> {
  try {
    await link(temp, target);
  } catch (err) {
    if (!(isErrorWithCode(err) && NO_HARD_LINKS.has(err.code ?? ""))) throw err;
    await copyFile(temp, target, constants.COPYFILE_EXCL);
  }
}

async function createOne(workspaceReal: string, file: DemoFile): Promise<"created" | "skipped"> {
  const target = demoFileTarget(workspaceReal, file.path);
  if (target === null) throw outside(file.path);
  await makeFoldersInside(workspaceReal, path.dirname(target), file.path);
  const temp = `${target}.${randomUUID()}.demo-tmp`;
  try {
    await writeNewFileExclusive(workspaceReal, temp, file.content);
    await assertFolderInside(workspaceReal, path.dirname(target), file.path);
    await placeWithoutClobber(temp, target);
    return "created";
  } catch (err) {
    if (isErrorWithCode(err) && err.code === "EEXIST") return "skipped";
    throw err;
  } finally {
    await removeTemp(temp);
  }
}

export async function seedDemoFiles(workspaceRoot: string, files: readonly DemoFile[]): Promise<DemoSeedResult> {
  const workspaceReal = await realpath(workspaceRoot);
  const result: DemoSeedResult = { created: [], skipped: [] };
  for (const file of files) {
    const outcome = await createOne(workspaceReal, file);
    result[outcome].push(file.path);
  }
  return result;
}
