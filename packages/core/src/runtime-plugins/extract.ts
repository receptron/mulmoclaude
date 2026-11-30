// Extracting a runtime plugin's tgz into its version-keyed cache slot.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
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
