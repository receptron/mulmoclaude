// Which OSes the publish smoke (.github/workflows/mulmoclaude_smoke.yaml) runs on.
//
// Usage: git diff --name-only BASE...HEAD | node scripts/mulmoclaude/smokeOs.mjs <event-name>
// Prints a JSON array of runner labels for the job matrix.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ALL_OSES = ["ubuntu-latest", "macos-latest", "windows-latest"];
export const PR_BASE_OSES = ["ubuntu-latest"];

// What differs per OS in the tarball boot (#3727): spawning npm and the
// launcher (`.cmd` shims), finding the package's own files by walking up from
// where it is installed, finding the claude CLI, and the server entry's own
// per-platform boot branches. The launcher's
// package.json is left out: nearly every change to it is a version bump or a
// dep-range sweep, which push-to-main and the daily run still cover. Add an
// entry when a macOS- or Windows-only failure shows a file belongs here (#3806).
export const LAUNCH_PATH_PATTERNS = [
  /^scripts\/mulmoclaude\//,
  /^\.github\/workflows\/mulmoclaude_smoke\.yaml$/,
  /^packages\/mulmoclaude\/bin\//,
  /^packages\/mulmoclaude\/server\/index\.ts$/,
  /^packages\/mulmoclaude\/server\/utils\/[^/]+\.mjs$/,
  /^packages\/mulmoclaude\/server\/utils\/(packageRoot|claudeBin|clientDir)\.ts$/,
  /^packages\/mulmoclaude\/server\/agent\/config\.ts$/,
  /^packages\/mulmoclaude\/server\/system\/appVersion\.ts$/,
];

export function touchesLaunchPath(changedFiles) {
  return changedFiles.some((file) => LAUNCH_PATH_PATTERNS.some((pattern) => pattern.test(file)));
}

export function smokeOses({ eventName, changedFiles }) {
  if (eventName !== "pull_request") return ALL_OSES;
  return touchesLaunchPath(changedFiles) ? ALL_OSES : PR_BASE_OSES;
}

export function parseChangedFiles(text) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [, , eventName] = process.argv;
  if (!eventName) {
    console.error("usage: git diff --name-only BASE...HEAD | node scripts/mulmoclaude/smokeOs.mjs <event-name>");
    process.exit(2);
  }
  const changedFiles = eventName === "pull_request" ? parseChangedFiles(readFileSync(0, "utf8")) : [];
  console.log(JSON.stringify(smokeOses({ eventName, changedFiles })));
}
