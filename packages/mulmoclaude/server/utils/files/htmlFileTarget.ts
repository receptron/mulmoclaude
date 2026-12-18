// The file behind a `/htmlfile` request, judged by what the path resolves to.

import { realpath, stat } from "node:fs/promises";
import path from "node:path";

export interface HtmlFileRules {
  extension: RegExp;
  refusesTarget: (target: string) => boolean;
}

/** The real path of a regular file this mount may serve, or null. */
export async function htmlFileTarget(absPath: string, rules: HtmlFileRules): Promise<string | null> {
  try {
    const target = await realpath(absPath);
    if (!rules.extension.test(path.basename(target)) || rules.refusesTarget(target)) return null;
    return (await stat(target)).isFile() ? target : null;
  } catch {
    return null;
  }
}
