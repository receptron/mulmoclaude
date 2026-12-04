// Writes the welcome's demo files into the workspace (#1037 A-5). Each file is created exclusively, inside
// the workspace (proven on the real path before any byte is written): a file already there — even one
// that appeared a moment ago, from a second click — is left as it is and reported as skipped.
import { realpath } from "node:fs/promises";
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

async function createOne(workspaceReal: string, file: DemoFile): Promise<"created" | "skipped"> {
  const target = demoFileTarget(workspaceReal, file.path);
  if (target === null) throw new Error(`demo file path leaves the workspace: ${file.path}`);
  try {
    await writeNewFileExclusive(workspaceReal, target, file.content);
    return "created";
  } catch (err) {
    if (isErrorWithCode(err) && err.code === "EEXIST") return "skipped";
    throw err;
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
