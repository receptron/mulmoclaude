// rename(2) is atomic on POSIX; Node's Windows fallback (copy+unlink) is still safer than truncating in place.
// Readers always see either the old file or the new — never a half-written one.
//
// Single source of truth for atomic file writes across the whole monorepo
// (host, core, plugins). Previously copy-pasted four times, so a Windows retry
// fix landed in only one (#2399, precedent #2222).

import { mkdirSync, promises, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stagingNameFor } from "./stagingName.js";
import { renameSyncWithWindowsRetry, renameWithWindowsRetry } from "./rename.js";
import { writeInsideWorkspace, writeInsideWorkspaceSync } from "./workspaceWrite.js";

export interface WriteAtomicOptions {
  mode?: number;
  /** Give the staging file a random suffix so concurrent writers to the same
   *  destination can't collide at the OS layer.
   *
   *  Defaults to `true`, and opting out is almost always wrong. A shared
   *  `${filePath}.tmp` means two writers of one file race: the second write
   *  overwrites the first's staging file, or one rename/unlink pulls it out
   *  from under the other, surfacing as `ENOENT … rename '<file>.tmp'`. That is
   *  not theoretical — it fired in production on session meta, where ten
   *  distinct callers (`setClaudeSessionId`, `backfillOrigin`,
   *  `incrementUserQueryCount`, …) all write the same `<sessionId>.json`
   *  (#2222).
   *
   *  Pass `false` only when you specifically need the staging path to be
   *  predictable (e.g. a single-writer token file, or a test that pre-creates
   *  it to force a write failure). Ignored for a path the workspace boundary covers: the name there is always unique. */
  uniqueTmp?: boolean;
}

// Unique staging names are the safe default: the cost is a random suffix, the
// cost of the alternative is a lost update under concurrency (#2222).
const DEFAULT_UNIQUE_TMP = true;

// Swaps only the last name, keeping the path as spelled: `path.join` would fold a `..` after a linked folder.
function stagingPathFor(filePath: string): string {
  const leaf = path.basename(filePath);
  const dir = filePath.endsWith(leaf) ? filePath.slice(0, filePath.length - leaf.length) : `${path.dirname(filePath)}${path.sep}`;
  return `${dir}${stagingNameFor(leaf)}`;
}

function tmpPathFor(filePath: string, uniqueTmp: boolean | undefined): string {
  return (uniqueTmp ?? DEFAULT_UNIQUE_TMP) ? stagingPathFor(filePath) : `${filePath}.tmp`;
}

// Forcing utf-8 on a Uint8Array would re-encode the bytes — wrong for PNGs and other binary blobs.
function writeOptionsFor(content: string | Uint8Array, mode: number | undefined): { encoding?: "utf-8" | undefined; mode?: number | undefined } {
  return typeof content === "string" ? { encoding: "utf-8", mode } : { mode };
}

export async function writeFileAtomic(filePath: string, content: string | Uint8Array, opts: WriteAtomicOptions = {}): Promise<void> {
  if (await writeInsideWorkspace(filePath, content, { mode: opts.mode })) return;
  const tmp = tmpPathFor(filePath, opts.uniqueTmp);
  await promises.mkdir(path.dirname(filePath), { recursive: true });
  try {
    await promises.writeFile(tmp, content, writeOptionsFor(content, opts.mode));
    await renameWithWindowsRetry(tmp, filePath);
  } catch (err) {
    await promises.unlink(tmp).catch(() => {});
    throw err;
  }
}

export function writeFileAtomicSync(filePath: string, content: string | Uint8Array, opts: WriteAtomicOptions = {}): void {
  if (writeInsideWorkspaceSync(filePath, content, { mode: opts.mode })) return;
  const tmp = tmpPathFor(filePath, opts.uniqueTmp);
  mkdirSync(path.dirname(filePath), { recursive: true });
  try {
    writeFileSync(tmp, content, writeOptionsFor(content, opts.mode));
    renameSyncWithWindowsRetry(tmp, filePath);
  } catch (err) {
    try {
      unlinkSync(tmp);
    } catch {
      // best-effort cleanup
    }
    throw err;
  }
}
