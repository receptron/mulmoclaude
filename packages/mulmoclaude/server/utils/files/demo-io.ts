// Writes the welcome's demo files into the workspace (#1037 A-5), never over anything already there and
// never outside the workspace:
// - before any folder is made, the nearest existing ancestor of the target must resolve inside the
//   workspace, so a link out of it cannot get folders created at the far end;
// - each file is written whole to a temp sibling (verified inside the workspace), then linked to its
//   name, which fails if the name exists — a second click, or a file the user has, is left alone and
//   reported as skipped. A failed write leaves no half file behind for a retry to mistake for done.
import { existsSync } from "node:fs";
import { link, realpath, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { writeNewFileExclusive } from "./upload-io.js";
import { isErrorWithCode } from "../types.js";
import type { DemoFile } from "../../workspace/demo/demoFiles.js";

export interface DemoSeedResult {
  created: string[];
  skipped: string[];
}

/** The absolute path of a workspace-relative demo path, or null when it would leave the workspace. */
export function demoFileTarget(workspaceReal: string, relativePath: string): string | null {
  const segments = relativePath.split("/");
  if (path.isAbsolute(relativePath) || segments.some((segment) => segment === ".." || segment === "")) return null;
  return path.join(workspaceReal, ...segments);
}

const isInside = (child: string, root: string): boolean => {
  const relative = path.relative(root, child);
  return relative === "" || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative));
};

/** Whether the deepest folder of `target` that already exists resolves inside the workspace. */
async function ancestorStaysInside(workspaceReal: string, target: string): Promise<boolean> {
  const ancestors = (dir: string): string[] => (dir === workspaceReal || dir === path.dirname(dir) ? [dir] : [dir, ...ancestors(path.dirname(dir))]);
  const existing = ancestors(path.dirname(target)).find((dir) => existsSync(dir));
  return existing !== undefined && isInside(await realpath(existing), workspaceReal);
}

const removeQuietly = async (file: string): Promise<void> => {
  await unlink(file).catch(() => undefined);
};

async function createOne(workspaceReal: string, file: DemoFile): Promise<"created" | "skipped"> {
  const target = demoFileTarget(workspaceReal, file.path);
  if (target === null || !(await ancestorStaysInside(workspaceReal, target))) throw new Error(`demo file path leaves the workspace: ${file.path}`);
  const temp = `${target}.${randomUUID()}.demo-tmp`;
  try {
    await writeNewFileExclusive(workspaceReal, temp, file.content);
    await link(temp, target);
    return "created";
  } catch (err) {
    if (isErrorWithCode(err) && err.code === "EEXIST") return "skipped";
    throw err;
  } finally {
    await removeQuietly(temp);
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
