// The file behind a `/htmlfile` request, judged by what the path resolves to.

import { realpath, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { openResolvedFile } from "@mulmoclaude/core/files";

export interface HtmlFileRules {
  workspaceRoot: string;
  extension: RegExp;
  refusesTarget: (target: string) => boolean;
}

async function regularFileOrClose(handle: FileHandle): Promise<FileHandle | null> {
  const isFile = await handle.stat().then(
    (stats) => stats.isFile(),
    () => false,
  );
  if (isFile) return handle;
  await handle.close();
  return null;
}

/** A handle on a regular file this mount may serve, or null. The caller closes it. */
export async function openHtmlFile(absPath: string, rules: HtmlFileRules): Promise<FileHandle | null> {
  try {
    const target = await realpath(absPath);
    if (!rules.extension.test(path.basename(target)) || rules.refusesTarget(target)) return null;
    const handle = await openResolvedFile(rules.workspaceRoot, target);
    return handle === null ? null : await regularFileOrClose(handle);
  } catch {
    return null;
  }
}
