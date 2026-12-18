// The file behind a `/htmlfile` request, judged by what the path resolves to.

import { realpath, type FileHandle } from "node:fs/promises";
import path from "node:path";
import { openResolvedFile } from "@mulmoclaude/core/files";

export const HTML_DOCUMENT_EXT_RE = /\.html?$/i;

export interface HtmlFileRules {
  workspaceRoot: string;
  extension: RegExp;
  refusesTarget: (target: string) => boolean;
}

// The URL's own segments are checked before this; a link can still lead into a hidden folder.
const isHiddenMedia = (target: string): boolean => !HTML_DOCUMENT_EXT_RE.test(target) && target.split(path.sep).some((segment) => segment.startsWith("."));

async function regularFileOrClose(handle: FileHandle): Promise<FileHandle | null> {
  const isFile = await handle.stat().then(
    (stats) => stats.isFile(),
    () => false,
  );
  if (isFile) return handle;
  await handle.close();
  return null;
}

export interface OpenedHtmlFile {
  handle: FileHandle;
  /** The file's own path, links followed: its extension says what the bytes are. */
  target: string;
}

/** A regular file this mount may serve, opened, or null. The caller closes the handle. */
export async function openHtmlFile(absPath: string, rules: HtmlFileRules): Promise<OpenedHtmlFile | null> {
  try {
    const target = await realpath(absPath);
    if (!rules.extension.test(path.basename(target)) || isHiddenMedia(target) || rules.refusesTarget(target)) return null;
    const opened = await openResolvedFile(rules.workspaceRoot, target);
    const handle = opened === null ? null : await regularFileOrClose(opened);
    return handle === null ? null : { handle, target };
  } catch {
    return null;
  }
}
