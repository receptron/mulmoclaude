// The running app's version, read once from the nearest package.json above this file — the
// launcher's own, in dev (`packages/mulmoclaude/server/…`) and in a tarball (`<pkg>/dist/server/…`).

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { errorMessage } from "../utils/errors.js";
import { hasStringProp } from "../utils/types.js";
import { nearestPackageRoot } from "../utils/packageRoot.js";
import { log } from "./logger/index.js";

function appPackageJsonPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return join(nearestPackageRoot(here, existsSync) ?? join(here, "..", ".."), "package.json");
}

function readAppVersion(): string {
  const pkgPath = appPackageJsonPath();
  try {
    const parsed: unknown = JSON.parse(readFileSync(pkgPath, "utf8"));
    if (hasStringProp(parsed, "version") && parsed.version.length > 0) return parsed.version;
    log.warn("appVersion", "package.json has no usable version field", { pkgPath });
  } catch (err) {
    log.warn("appVersion", "failed to read package.json", { pkgPath, error: errorMessage(err) });
  }
  return "unknown";
}

/** Frozen at module load — package.json never changes mid-process. */
export const APP_VERSION: string = readAppVersion();
