import path from "path";
import { mkdir } from "fs/promises";
import { workspaceFolderPath } from "@mulmoclaude/core/files";
import { WORKSPACE_FILES, workspacePath } from "../../workspace/paths.js";
import { resolvePath } from "./workspace-io.js";
import { loadJsonFile, writeJsonAtomic } from "./json.js";

const root = (workspaceRoot?: string) => workspaceRoot ?? workspacePath;

export function loadUserTasks<T>(workspaceRoot?: string): T[] {
  const tasks = loadJsonFile<T[]>(resolvePath(root(workspaceRoot), WORKSPACE_FILES.schedulerUserTasks), []);
  return Array.isArray(tasks) ? tasks : [];
}

export async function saveUserTasks<T>(tasks: T[], workspaceRoot?: string): Promise<void> {
  const filePath = resolvePath(root(workspaceRoot), WORKSPACE_FILES.schedulerUserTasks);
  await mkdir(workspaceFolderPath(path.dirname(filePath)), { recursive: true });
  await writeJsonAtomic(filePath, tasks);
}
