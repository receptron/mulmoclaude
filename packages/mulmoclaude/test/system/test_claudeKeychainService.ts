// The Keychain item a Claude profile's login lives in (#3876). The naming was checked
// against Claude Code 2.1.352: an item under the hashed name for a temporary
// CLAUDE_CONFIG_DIR made `claude auth status` report a login, the default item did not,
// and a trailing slash on the same dir found nothing. Expected hashes come from `shasum -a 256`.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { claudeKeychainServices, DEFAULT_KEYCHAIN_SERVICE } from "../../server/system/claudeKeychainService.js";
import { readFromKeychain, type KeychainLookup } from "../../server/system/credentials.js";
import { ONE_HOUR_MS } from "../../server/utils/time.js";

const DEFAULT_DIR = "/Users/u/.claude";
const WORK_DIR = "/Users/u/.claude-work";

describe("claudeKeychainServices", () => {
  it("is the default item when CLAUDE_CONFIG_DIR is unset or blank", () => {
    [undefined, "", "  "].forEach((value) => assert.deepEqual(claudeKeychainServices(value, DEFAULT_DIR), [DEFAULT_KEYCHAIN_SERVICE], String(value)));
  });

  it("is only the profile's hashed item for another dir", () => {
    assert.deepEqual(claudeKeychainServices(WORK_DIR, DEFAULT_DIR), ["Claude Code-credentials-87169a1d"]);
  });

  it("hashes the value exactly as written", () => {
    assert.deepEqual(claudeKeychainServices(`${WORK_DIR}/`, DEFAULT_DIR), ["Claude Code-credentials-3da2f7b1"]);
  });

  it("falls back to the default item only when the value is the default dir", () => {
    assert.deepEqual(claudeKeychainServices(DEFAULT_DIR, DEFAULT_DIR), ["Claude Code-credentials-ff2684fe", DEFAULT_KEYCHAIN_SERVICE]);
  });
});

const login = (accessToken: string): string =>
  JSON.stringify({ claudeAiOauth: { accessToken, refreshToken: `${accessToken}-refresh`, expiresAt: Date.now() + ONE_HOUR_MS } });

// A Keychain holding two profiles' logins; a lookup answers by its `-s` argument.
function twoProfileKeychain(items: Record<string, string>): KeychainLookup {
  return async (lookupArgs) => {
    const service = lookupArgs[lookupArgs.indexOf("-s") + 1];
    return service === undefined ? null : (items[service] ?? null);
  };
}

describe("readFromKeychain — two profiles under one macOS user", () => {
  const defaultLogin = login("default-profile");
  const workLogin = login("work-profile");

  it("reads the work profile's own login, not the default one", async () => {
    const keychain = twoProfileKeychain({ [DEFAULT_KEYCHAIN_SERVICE]: defaultLogin, "Claude Code-credentials-87169a1d": workLogin });
    assert.equal(await readFromKeychain(claudeKeychainServices(WORK_DIR, DEFAULT_DIR), keychain), workLogin);
  });

  it("finds nothing for a profile with no login of its own, even though the default has one", async () => {
    const keychain = twoProfileKeychain({ [DEFAULT_KEYCHAIN_SERVICE]: defaultLogin });
    assert.equal(await readFromKeychain(claudeKeychainServices(WORK_DIR, DEFAULT_DIR), keychain), null);
  });

  it("reads the default login when CLAUDE_CONFIG_DIR is unset", async () => {
    const keychain = twoProfileKeychain({ [DEFAULT_KEYCHAIN_SERVICE]: defaultLogin, "Claude Code-credentials-87169a1d": workLogin });
    assert.equal(await readFromKeychain(claudeKeychainServices(undefined, DEFAULT_DIR), keychain), defaultLogin);
  });

  // Seen on Claude Code 2.1.352: with CLAUDE_CONFIG_DIR set to ~/.claude it wrote the hashed
  // item with the account details and empty tokens, and kept using the default item's tokens.
  it("for the default dir set explicitly, takes the usable login of the hashed and default items", async () => {
    const emptyTokens = JSON.stringify({ claudeAiOauth: { accessToken: "", refreshToken: "", expiresAt: Date.now() + ONE_HOUR_MS } });
    const services = claudeKeychainServices(DEFAULT_DIR, DEFAULT_DIR);
    const hashedEmpty = twoProfileKeychain({ [DEFAULT_KEYCHAIN_SERVICE]: defaultLogin, "Claude Code-credentials-ff2684fe": emptyTokens });
    assert.equal(await readFromKeychain(services, hashedEmpty), defaultLogin);
    const hashedOnly = twoProfileKeychain({ "Claude Code-credentials-ff2684fe": workLogin });
    assert.equal(await readFromKeychain(services, hashedOnly), workLogin);
  });
});
