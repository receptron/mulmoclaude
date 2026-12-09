// Type declarations for smokeOs.mjs.

export type RunnerLabel = "ubuntu-latest" | "macos-latest" | "windows-latest";

export const ALL_OSES: readonly RunnerLabel[];
export const PR_BASE_OSES: readonly RunnerLabel[];
export const LAUNCH_PATH_PATTERNS: readonly RegExp[];

/** True when any repo-relative path is on the launcher's per-OS boot path. */
export function touchesLaunchPath(changedFiles: readonly string[]): boolean;

/** Every OS outside a PR; on a PR, macOS and Windows only when the launch path changed. */
export function smokeOses(input: { eventName: string; changedFiles: readonly string[] }): readonly RunnerLabel[];

/** `git diff --name-only` output → non-empty, trimmed paths. */
export function parseChangedFiles(text: string): string[];
