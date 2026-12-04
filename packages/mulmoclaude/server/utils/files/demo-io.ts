// Writes the welcome's demo files into the workspace (#1037 A-5). A file already there is left as it is
// and reported as skipped, so adding twice changes nothing and nothing the user has is overwritten.
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "@mulmoclaude/core/files";
import type { DemoFile } from "../../workspace/demo/demoFiles.js";

export interface DemoSeedResult {
  created: string[];
  skipped: string[];
}

export async function seedDemoFiles(workspaceRoot: string, files: readonly DemoFile[]): Promise<DemoSeedResult> {
  const result: DemoSeedResult = { created: [], skipped: [] };
  for (const file of files) {
    const absolute = path.join(workspaceRoot, ...file.path.split("/"));
    if (existsSync(absolute)) {
      result.skipped.push(file.path);
      continue;
    }
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFileAtomic(absolute, file.content);
    result.created.push(file.path);
  }
  return result;
}
