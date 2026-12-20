import { readdir, stat } from "node:fs/promises";
import { isErrorWithCode } from "@mulmoclaude/common";
import { closestExistingReal } from "./workspaceBoundary.js";

/** Whether a failed read of `target` means there is nothing there. Not so for a denied read, nor for a link, in the path or
 *  as its end, whose own target is missing: the files may be back once that target is. */
export const meansMissing = (target: string, err: unknown): boolean => isErrorWithCode(err) && err.code === "ENOENT" && closestExistingReal(target) !== null;

/** `listOrEmpty`, with a file standing where the folder would be, or above it, read as empty too: it holds no entries. */
export async function listFolderOrEmpty(dir: string): Promise<string[]> {
  const found = await stat(dir).catch((err: unknown) => (isErrorWithCode(err) && err.code === "ENOTDIR" ? "under a file" : null));
  if (found === "under a file") return [];
  return found !== null && !found.isDirectory() ? [] : listOrEmpty(dir);
}

/** `readdir`, with a missing folder read as empty. Any other failure rejects: the caller is about to act on "there is nothing". */
export async function listOrEmpty(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch (err) {
    if (meansMissing(dir, err)) return [];
    throw err;
  }
}
