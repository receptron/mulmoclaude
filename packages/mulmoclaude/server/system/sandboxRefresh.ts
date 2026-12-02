// The background refresh of a stale sandbox image (#3728), with docker and npm passed in so every
// branch can be driven by a test. `docker build -t` moves the tag only when the build finishes, so a
// turn started meanwhile runs the old image and the next one the new.
import { shouldRefreshSandboxImage, type SandboxImageInfo } from "./sandboxImageInfo.js";

export interface SandboxRefreshDeps {
  /** npm's latest CLI version, or null when npm could not be asked. */
  latestVersion: () => Promise<string | null>;
  /** The labels of the image under the tag now, or null when there is none. */
  inspect: () => Promise<SandboxImageInfo | null>;
  /** The id under the tag now, or null. */
  imageId: () => Promise<string | null>;
  build: (sha: string, version: string) => Promise<void>;
  /** Removes an image by id; rejects while a container still uses it. */
  remove: (imageId: string) => Promise<void>;
  info: (message: string, data?: Record<string, unknown>) => void;
  warn: (message: string, data?: Record<string, unknown>) => void;
}

export type SandboxRefreshOutcome = "busy" | "kept" | "refreshed" | "failed";

const refreshState = { running: false };

async function removeReplaced(replacedId: string | null, deps: SandboxRefreshDeps): Promise<void> {
  if (replacedId === null || replacedId === (await deps.imageId())) return;
  try {
    await deps.remove(replacedId);
  } catch (err) {
    // Still referenced by a container started before the tag moved; it goes at a later refresh or by hand.
    deps.info("the replaced sandbox image is still in use; left in place", { imageId: replacedId, reason: String(err) });
  }
}

async function refreshIfStale(sha: string, deps: SandboxRefreshDeps): Promise<SandboxRefreshOutcome> {
  const latest = await deps.latestVersion();
  const current = await deps.inspect();
  // Another installation's image (a different Dockerfile) is that installation's to rebuild.
  if (current === null || current.dockerfileSha !== sha || !shouldRefreshSandboxImage(current, latest) || latest === null) return "kept";
  const replacedId = await deps.imageId();
  deps.info("rebuilding the stale sandbox image in the background", { from: current.claudeCodeVersion ?? "unrecorded", to: latest });
  await deps.build(sha, latest);
  deps.info("sandbox image refreshed; the next agent turn uses it", { claudeCodeVersion: latest });
  await removeReplaced(replacedId, deps);
  return "refreshed";
}

/** At most one refresh per process; never throws — a failed refresh leaves the current image. */
export async function refreshSandboxImage(sha: string, deps: SandboxRefreshDeps): Promise<SandboxRefreshOutcome> {
  if (refreshState.running) return "busy";
  refreshState.running = true;
  try {
    return await refreshIfStale(sha, deps);
  } catch (err) {
    deps.warn("background refresh of the sandbox image failed; the current image stays", { error: String(err) });
    return "failed";
  } finally {
    refreshState.running = false;
  }
}
