// What the sandbox image is, read off its own labels — pure parsing, no
// `docker` calls (those live in `docker.ts`).
//
// Why this exists: the image is rebuilt only when `Dockerfile.sandbox`'s sha
// changes, so the Claude CLI baked into it is frozen for as long as that file
// stays put. #2842 was reported by someone who had to work out the CLI version
// by grepping the bundle inside their own image, because nothing on our side
// ever said which one was in play. Recording it at build time as a label makes
// it a one-line answer at boot instead.

import { ONE_DAY_MS } from "../utils/time.js";

export const DOCKERFILE_SHA_LABEL = "mulmoclaude.dockerfile.sha256";
export const CLAUDE_CODE_LABEL = "mulmoclaude.claude-code.version";

/** The floor our MCP config depends on: `alwaysLoad` (server/agent/config.ts)
 *  is read by CLI 2.1.121 and newer. An older CLI silently ignores it and
 *  keeps the ~5 s connect wait the field is there to escape (#2201, #2234). */
export const MIN_CLAUDE_CODE_VERSION = "2.1.121";

/** Past this the CLI in the image is far enough behind npm that a user hitting
 *  a CLI-side bug is likely chasing one already fixed upstream. A warn, never a
 *  forced rebuild: rebuilding costs minutes (LibreOffice layers) and is the
 *  user's call to make. */
export const SANDBOX_IMAGE_STALE_DAYS = 30;

/** Single `docker image inspect --format` template covering everything we read.
 *  One call, three answers — the sha check was already paying for it. */
export const IMAGE_INSPECT_FORMAT = `{{index .Config.Labels "${DOCKERFILE_SHA_LABEL}"}}|{{index .Config.Labels "${CLAUDE_CODE_LABEL}"}}|{{.Created}}`;

export interface SandboxImageInfo {
  dockerfileSha: string;
  /** `null` when the image predates the label, or was built without npm
   *  reachable so the version could not be resolved. */
  claudeCodeVersion: string | null;
  /** `null` when `.Created` was missing or unparsable. */
  ageDays: number | null;
}

// What docker emits for a label that isn't there. An unlabelled image gives an
// EMPTY field (verified against `docker image inspect`); `<no value>` is Go's
// output when `.Config.Labels` is nil rather than an empty map.
const ABSENT_LABEL_VALUES: ReadonlySet<string> = new Set(["", "<no value>"]);

/** What the build passes when it could not resolve a real version — it names
 *  no version, so the reader must not see it as one. Exported so the side that
 *  WRITES it and the side that reads it back can't drift apart.
 *
 *  Kept out of `ABSENT_LABEL_VALUES` because it is meaningless for the sha
 *  label: a rule that applies to one field should not be reachable from the
 *  other. */
export const UNRESOLVED_CLAUDE_CODE_VERSION = "latest";

const SEMVER_PATTERN = /^(\d+)\.(\d+)\.(\d+)/;
const PRERELEASE_PATTERN = /^\d+\.\d+\.\d+-/;

function parseSemver(raw: string): [number, number, number] | null {
  const match = SEMVER_PATTERN.exec(raw.trim());
  if (match === null) return null;
  const [, major, minor, patch] = match;
  if (major === undefined || minor === undefined || patch === undefined) return null;
  return [Number(major), Number(minor), Number(patch)];
}

/** `null` when either side isn't a parsable version. The caller must not fold
 *  "can't tell" into "too old" — a warn that fires on every boot for an
 *  unknowable reason is noise the reader learns to skip. */
export function isAtLeastVersion(version: string, minimum: string): boolean | null {
  const left = parseSemver(version);
  const right = parseSemver(minimum);
  if (left === null || right === null) return null;
  const [leftMajor, leftMinor, leftPatch] = left;
  const [rightMajor, rightMinor, rightPatch] = right;
  if (leftMajor !== rightMajor) return leftMajor > rightMajor;
  if (leftMinor !== rightMinor) return leftMinor > rightMinor;
  return leftPatch >= rightPatch;
}

// Characters an npm version can contain. Everything else is rejected before
// the value reaches a build arg, because the Dockerfile interpolates it into
// `npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}`, which the
// builder runs through a SHELL inside the image. `execFile`/`spawn` protect the
// host side, not that one. Anchored both ends on purpose — a prefix match would
// accept `1.2.3; …`, which is the whole problem.
const SAFE_VERSION_PATTERN = /^[0-9A-Za-z.+-]{1,64}$/;

/** Whether a resolved version is safe to hand to `docker build --build-arg`. */
export function isSafeVersionArg(raw: string): boolean {
  return SAFE_VERSION_PATTERN.test(raw);
}

function labelOrNull(raw: string | undefined): string | null {
  const value = raw?.trim() ?? "";
  return ABSENT_LABEL_VALUES.has(value) ? null : value;
}

function versionLabelOrNull(raw: string | undefined): string | null {
  const value = labelOrNull(raw);
  return value === UNRESOLVED_CLAUDE_CODE_VERSION ? null : value;
}

function ageDaysFrom(created: string | undefined, nowMs: number): number | null {
  const createdMs = Date.parse(created?.trim() ?? "");
  if (Number.isNaN(createdMs)) return null;
  return Math.floor((nowMs - createdMs) / ONE_DAY_MS);
}

/** Parse one `docker image inspect --format IMAGE_INSPECT_FORMAT` line. */
export function parseSandboxImageInfo(stdout: string, nowMs: number): SandboxImageInfo {
  const [sha, version, created] = stdout.trim().split("|");
  return {
    dockerfileSha: labelOrNull(sha) ?? "",
    claudeCodeVersion: versionLabelOrNull(version),
    ageDays: ageDaysFrom(created, nowMs),
  };
}

export interface SandboxImageWarning {
  message: string;
  data: Record<string, unknown>;
}

const REFRESH_HINT =
  "MulmoClaude rebuilds a stale image in the background when npm has a newer CLI (#3728); offline, or to force it, run `docker rmi mulmoclaude-sandbox` and restart";

/** Whether a background rebuild should replace the image now (#3728): only an image old enough to
 *  be stale, and only when npm has a CLI newer than the one inside it. `latestVersion` is null when
 *  npm could not be asked; then nothing is rebuilt, since a rebuild could not name its version. An
 *  image whose CLI version was never recorded is rebuilt once it is stale. */
export function shouldRefreshSandboxImage(info: SandboxImageInfo | null, latestVersion: string | null): boolean {
  if (info === null || latestVersion === null || info.ageDays === null) return false;
  if (info.ageDays < SANDBOX_IMAGE_STALE_DAYS) return false;
  if (info.claudeCodeVersion === null) return true;
  // A prerelease compares equal to its release by the numeric triplet, so it is replaced whenever
  // it is not exactly npm's latest.
  if (PRERELEASE_PATTERN.test(info.claudeCodeVersion)) return info.claudeCodeVersion !== latestVersion;
  return isAtLeastVersion(info.claudeCodeVersion, latestVersion) === false;
}

/** Every reason to nudge the user about this image, as data the caller logs.
 *  Returned rather than logged so the rules stay testable without a log spy. */
export function sandboxImageWarnings(info: SandboxImageInfo): SandboxImageWarning[] {
  const warnings: SandboxImageWarning[] = [];
  const { claudeCodeVersion, ageDays } = info;
  if (claudeCodeVersion !== null && isAtLeastVersion(claudeCodeVersion, MIN_CLAUDE_CODE_VERSION) === false) {
    warnings.push({
      message: "Claude CLI in the sandbox image is older than the version our MCP config needs",
      data: {
        claudeCodeVersion,
        required: MIN_CLAUDE_CODE_VERSION,
        effect: "`alwaysLoad` is ignored, so the broker gets only the CLI's short default connect wait",
        fix: REFRESH_HINT,
      },
    });
  }
  if (ageDays !== null && ageDays >= SANDBOX_IMAGE_STALE_DAYS) {
    warnings.push({
      message: "sandbox image is stale — its Claude CLI is frozen at build time and only a rebuild moves it",
      data: { ageDays, staleAfterDays: SANDBOX_IMAGE_STALE_DAYS, fix: REFRESH_HINT },
    });
  }
  return warnings;
}
