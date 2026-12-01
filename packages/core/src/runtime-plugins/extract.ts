// Extracting a runtime plugin's tgz into its version-keyed cache slot.
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";

/** Sentinel file written at the end of a successful extract. The
 *  loader uses its presence (not just `existsSync(cachePath)`) as the
 *  cache-validity check, so a partial extract (interrupted tar, ENOSPC
 *  half-write) is detected and re-extracted on the next boot instead
 *  of becoming a permanent broken state. */
export const EXTRACT_MARKER = ".extract-complete";

export function isCacheValid(cachePath: string): boolean {
  return existsSync(path.join(cachePath, EXTRACT_MARKER));
}

// The archive can ship its own `.extract-complete` — as a symlink, writing through which would empty
// whatever it points at outside the folder. Whatever is there is removed (a link is removed, never its
// target), and the marker is created only if nothing is in its place (`wx`), so it is never followed.
function writeMarker(markerPath: string): void {
  rmSync(markerPath, { recursive: true, force: true });
  writeFileSync(markerPath, "", { flag: "wx" });
}

/** Run `tar xzf` to extract a tgz into the version-keyed cache slot.
 *  `--strip-components=1` drops the `package/` prefix that npm packs
 *  add. `execFileSync` (not `execSync`) so paths bypass shell parsing
 *  and never trip on metacharacters in workspace paths. Synchronous
 *  because boot is single-threaded and the alternative (a stream
 *  pipeline) adds dependencies for no benefit.
 *
 *  On failure, the partial directory is removed so the next boot
 *  re-extracts cleanly (no sticky broken state). The completion
 *  marker is written ONLY after tar exits 0 — readers should test
 *  `isCacheValid()`, not `existsSync(cachePath)`. */
export function extractTgz(tgzAbs: string, destDir: string): void {
  // Wipe any leftover from a previous failed extract before writing.
  if (existsSync(destDir)) rmSync(destDir, { recursive: true, force: true });
  mkdirSync(destDir, { recursive: true });
  try {
    execFileSync("tar", ["-xzf", tgzAbs, "-C", destDir, "--strip-components=1"], { stdio: "pipe" });
    writeMarker(path.join(destDir, EXTRACT_MARKER));
  } catch (err) {
    // Tear down the partial tree so isCacheValid() stays false next boot.
    try {
      rmSync(destDir, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
    throw err;
  }
}

const removeQuietly = (dir: string): void => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // best-effort cleanup
  }
};

// Moves a complete staging folder into place. A folder already there is either complete — another
// process published the same content key, i.e. the same bytes, first — and is kept, or a partial
// leftover with no marker (a crash, or an extract from before this was atomic), which is replaced.
export function publishStaged(staging: string, destDir: string): void {
  try {
    renameSync(staging, destDir);
    return;
  } catch (err) {
    if (isCacheValid(destDir)) {
      removeQuietly(staging);
      return;
    }
    if (!existsSync(destDir)) throw err;
  }
  rmSync(destDir, { recursive: true, force: true });
  try {
    renameSync(staging, destDir);
  } catch (err) {
    if (!isCacheValid(destDir)) throw err;
    removeQuietly(staging);
  }
}

/** Unpack `bytes` (a gzipped npm tarball) to `destDir` so that no reader ever sees a partial tree, even
 *  with two processes (MulmoClaude and MulmoTerminal on one workspace) unpacking the same folder at once:
 *  into a unique sibling folder, completed with the marker, then renamed into place. The bytes are the
 *  ones the caller already read and keyed the folder by, so what is unpacked is what the key names. */
export function extractBytesAtomically(bytes: Buffer, destDir: string): void {
  if (isCacheValid(destDir)) return;
  const parent = path.dirname(destDir);
  mkdirSync(parent, { recursive: true });
  const staging = mkdtempSync(path.join(parent, `.${path.basename(destDir)}-`));
  try {
    execFileSync("tar", ["-xzf", "-", "-C", staging, "--strip-components=1"], { input: bytes, stdio: ["pipe", "pipe", "pipe"] });
    writeMarker(path.join(staging, EXTRACT_MARKER));
    publishStaged(staging, destDir);
  } catch (err) {
    removeQuietly(staging);
    throw err;
  }
}
