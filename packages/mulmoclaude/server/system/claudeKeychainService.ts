// Which macOS Keychain items hold Claude Code's login for a given config dir.
// Pure: the caller passes `CLAUDE_CONFIG_DIR` as the server saw it and the default dir.

import { createHash } from "node:crypto";
import { resolve } from "node:path";

export const DEFAULT_KEYCHAIN_SERVICE = "Claude Code-credentials";

const PROFILE_HASH_HEX_CHARS = 8;

const isBlank = (value: string | undefined): value is undefined | "" => value === undefined || value.trim() === "";

/** Whether `CLAUDE_CONFIG_DIR` selects a directory other than the default one, however spelled. */
export function isSeparateProfile(configDirEnv: string | undefined, defaultConfigDir: string): boolean {
  return !isBlank(configDirEnv) && resolve(configDirEnv) !== resolve(defaultConfigDir);
}

/** The item names to read, most specific first. Unset or blank: the default item. Otherwise
 *  the CLI's per-profile item, `Claude Code-credentials-` plus the first eight hex digits of
 *  the SHA-256 of the value exactly as written (a trailing slash names another item). The
 *  default item is a fallback only when the value IS the default dir, as the CLI does;
 *  for any other profile it holds another login and never supplies one. */
export function claudeKeychainServices(configDirEnv: string | undefined, defaultConfigDir: string): string[] {
  if (isBlank(configDirEnv)) return [DEFAULT_KEYCHAIN_SERVICE];
  const profileHash = createHash("sha256").update(configDirEnv).digest("hex").slice(0, PROFILE_HASH_HEX_CHARS);
  const profileService = `${DEFAULT_KEYCHAIN_SERVICE}-${profileHash}`;
  return configDirEnv === defaultConfigDir ? [profileService, DEFAULT_KEYCHAIN_SERVICE] : [profileService];
}
