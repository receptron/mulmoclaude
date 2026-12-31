// MulmoClaude's binding of the shared by-path file access (presentDocument /
// presentHtml's `path` argument) to this host's workspace root.
//
// The rules — what a `path` may be, how it resolves, why there is deliberately
// no containment check, and why `write` refuses to create — live in
// `@mulmoclaude/core/files` (`byPath.ts`), shared with MulmoTerminal so one tool
// call cannot mean two different things in the two apps. This file only supplies
// the root, and which host files stay out of reach while the agent is sandboxed.

import path from "node:path";
import { realpath } from "node:fs/promises";
import { createByPathFileOps, existsAsFile as coreExistsAsFile, openResolvedFile, resolveByPath as coreResolveByPath } from "@mulmoclaude/core/files";
import type { FileOps } from "gui-chat-protocol";
import { workspacePath } from "../../workspace/workspace.js";
import { agentRunsOnHost } from "../../system/docker.js";
import { log } from "../../system/logger/index.js";
import { errorMessage } from "../errors.js";
import { withDirectoryLock } from "./directory-lock.js";
import { isProtectedHostFile } from "../../agent/protectedHostFiles.js";

export { HTML_EXTENSIONS, MARKDOWN_EXTENSIONS } from "@mulmoclaude/core/files";

const rootFor = () => workspacePath;

// Without a sandbox the agent reads and writes these files directly, so there is nothing to keep from it.
export function refusesTarget(target: string): boolean {
  if (agentRunsOnHost()) return false;
  try {
    if (!isProtectedHostFile(target)) return false;
    log.warn("files", "a path argument reached a file the sandbox is kept from; refused", { path: target });
  } catch (error) {
    log.error("files", "could not check a path argument against the host's private files; refused", { path: target, error: errorMessage(error) });
  }
  return true;
}

/** Absolute on-disk path for a caller-supplied path, or null when unusable. */
export function resolveByPath(value: string, extensions: readonly string[]): string | null {
  return coreResolveByPath(rootFor(), value, extensions);
}

/** True when the path names an existing regular file. */
export async function existsAsFile(value: string, extensions: readonly string[]): Promise<boolean> {
  return coreExistsAsFile(rootFor(), value, extensions, refusesTarget);
}

/** The text of a file already resolved to `target` (a realpath), or null when it is gone or has moved out of the workspace. */
export async function readResolvedText(target: string): Promise<string | null> {
  const handle = await openResolvedFile(rootFor(), target);
  if (handle === null) return null;
  try {
    return await handle.readFile("utf-8");
  } finally {
    await handle.close();
  }
}

/** The folder of the file a write to `value` replaces: a link's target, as the write follows it. Null when there is no such file. */
async function folderWrittenTo(value: string, extensions: readonly string[]): Promise<string | null> {
  const absPath = resolveByPath(value, extensions);
  const target = absPath === null ? null : await realpath(absPath).catch(() => null);
  return target === null ? null : path.dirname(target);
}

/** `FileOps` over caller-supplied paths — the host's `files.byPath` capability. */
export function makeByPathFileOps(extensions: readonly string[]): FileOps {
  const files = createByPathFileOps({ rootFor, extensions, refusesTarget });
  const write: FileOps["write"] = async (value, content) => {
    const folder = await folderWrittenTo(value, extensions);
    // With no file there, the write itself refuses, and says why.
    if (folder === null) return files.write(value, content);
    return withDirectoryLock(folder, async () => {
      const folderNow = await folderWrittenTo(value, extensions);
      if (folderNow !== null && folderNow !== folder) throw new Error(`refusing to write: ${value} leads to another folder now`);
      await files.write(value, content);
    });
  };
  return { ...files, write };
}
