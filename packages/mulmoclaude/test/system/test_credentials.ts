// Tests for the pure credential helpers in `server/system/credentialsState.ts`.
// `readExpiresAt` narrows the Keychain blob to the token's expiry in epoch ms.
// `classifyCredentials` / `renewalDecision` decide whether a renewal — a billed
// `claude` session — is worth attempting at all; `pickCredentials` chooses
// between duplicate Keychain items.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ONE_SECOND_MS } from "../../server/utils/time.js";

import {
  classifyCredentials,
  MAX_CONSECUTIVE_RENEWAL_FAILURES,
  NO_RENEWAL_FAILURES,
  pickCredentials,
  readExpiresAt,
  recordRenewal,
  renewalDecision,
  RENEWAL_RETRY_COOLDOWN_MS,
  credentialStoreKind,
  renewalEnv,
  keychainOrFileReader,
  ownFileLogin,
  readBestCredentials,
  settingsAuthCheck,
  validAccessToken,
  validSandboxLogin,
} from "../../server/system/credentialsState.js";

describe("readExpiresAt", () => {
  const wrap = (expiresAt: unknown) => JSON.stringify({ claudeAiOauth: { expiresAt } });

  it("returns the epoch-ms number when expiresAt is a number (the Keychain's real shape)", () => {
    // Regression: a `typeof === "string"` guard used to reject this, so a valid
    // token read as "no expiry → expired" and forced a renew on every run.
    assert.equal(readExpiresAt(wrap(1784602611420)), 1784602611420);
  });

  it("parses an ISO-8601 string expiresAt to epoch ms (legacy CLI shape)", () => {
    const iso = "2026-07-21T03:00:00.000Z";
    assert.equal(readExpiresAt(wrap(iso)), Date.parse(iso));
  });

  it("returns null when claudeAiOauth is absent", () => {
    assert.equal(readExpiresAt(JSON.stringify({ other: 1 })), null);
  });

  it("returns null when expiresAt is absent", () => {
    assert.equal(readExpiresAt(JSON.stringify({ claudeAiOauth: {} })), null);
  });

  it("returns null for a non-numeric, non-date string expiresAt", () => {
    assert.equal(readExpiresAt(wrap("not-a-date")), null);
  });

  it("returns null for a boolean expiresAt", () => {
    assert.equal(readExpiresAt(wrap(true)), null);
  });

  it("returns null for invalid JSON", () => {
    assert.equal(readExpiresAt("{not json"), null);
  });

  it("returns null for a non-object top-level value", () => {
    assert.equal(readExpiresAt("42"), null);
    assert.equal(readExpiresAt("null"), null);
  });
});

const NOW_MS = Date.parse("2026-09-26T00:00:00Z");
const ONE_HOUR_MS = 3_600_000;

function blob(oauth: Record<string, unknown>): string {
  return JSON.stringify({ claudeAiOauth: { accessToken: "sk-ant-oat", refreshToken: "sk-ant-ort", expiresAt: NOW_MS + ONE_HOUR_MS, ...oauth } });
}

describe("classifyCredentials", () => {
  it("accepts a token that expires in the future", () => {
    assert.deepEqual(classifyCredentials(blob({}), NOW_MS), { kind: "valid", expiresMs: NOW_MS + ONE_HOUR_MS });
  });

  it("marks a past token with a refresh token as expired (renewable)", () => {
    assert.deepEqual(classifyCredentials(blob({ expiresAt: NOW_MS - ONE_HOUR_MS }), NOW_MS), { kind: "expired", expiresMs: NOW_MS - ONE_HOUR_MS });
  });

  it("treats a token inside the safety margin as expired", () => {
    assert.equal(classifyCredentials(blob({ expiresAt: NOW_MS + 1_000 }), NOW_MS).kind, "expired");
  });

  // The #3309 blob: a second Keychain item with nothing in it.
  it("rejects the empty shell (empty tokens, expiresAt 0) without renewing", () => {
    const empty = JSON.stringify({ claudeAiOauth: { accessToken: "", refreshToken: "", expiresAt: 0, scopes: [] } });
    assert.equal(classifyCredentials(empty, NOW_MS).kind, "unusable");
  });

  // With a refresh token the CLI can still renew, whatever the stored access token looks like.
  it("sends a broken expiry to renewal while a refresh token exists", () => {
    [0, -1, undefined, "not-a-date"].forEach((expiresAt) => {
      assert.deepEqual(
        classifyCredentials(blob({ expiresAt }), NOW_MS),
        { kind: "expired", expiresMs: typeof expiresAt === "number" ? expiresAt : null },
        String(expiresAt),
      );
    });
  });

  it("sends an empty or non-string access token to renewal while a refresh token exists", () => {
    ["", 42, undefined].forEach((accessToken) => {
      assert.equal(classifyCredentials(blob({ accessToken }), NOW_MS).kind, "expired", String(accessToken));
    });
  });

  it("rejects an empty access token when there is no refresh token either", () => {
    assert.equal(classifyCredentials(blob({ accessToken: "", refreshToken: "" }), NOW_MS).kind, "unusable");
  });

  it("rejects an expired token with no refresh token", () => {
    assert.equal(classifyCredentials(blob({ expiresAt: 0, refreshToken: 42 }), NOW_MS).kind, "unusable");
    assert.equal(classifyCredentials(blob({ expiresAt: NOW_MS - ONE_HOUR_MS, refreshToken: "" }), NOW_MS).kind, "unusable");
    assert.equal(classifyCredentials(blob({ expiresAt: NOW_MS - ONE_HOUR_MS, refreshToken: null }), NOW_MS).kind, "unusable");
  });

  it("still accepts a valid token that carries no refresh token", () => {
    assert.equal(classifyCredentials(blob({ refreshToken: undefined }), NOW_MS).kind, "valid");
  });

  it("rejects blobs with no claudeAiOauth block", () => {
    ["{not json", "null", "42", "[]", JSON.stringify({ other: 1 }), JSON.stringify({ claudeAiOauth: "x" })].forEach((raw) => {
      assert.equal(classifyCredentials(raw, NOW_MS).kind, "unusable", raw);
    });
  });

  it("names the reason so the log says what is wrong", () => {
    const verdict = classifyCredentials(blob({ expiresAt: 0, refreshToken: "" }), NOW_MS);
    assert.ok(verdict.kind === "unusable" && verdict.reason.includes("refresh token"));
  });
});

describe("renewalDecision / recordRenewal", () => {
  it("attempts when nothing has failed yet", () => {
    assert.deepEqual(renewalDecision(NO_RENEWAL_FAILURES, NOW_MS), { kind: "attempt" });
  });

  it("waits out the cooldown after a failure, then attempts again", () => {
    const failed = recordRenewal(NO_RENEWAL_FAILURES, false, NOW_MS);
    assert.deepEqual(renewalDecision(failed, NOW_MS + 1), { kind: "cooldown", retryInMs: RENEWAL_RETRY_COOLDOWN_MS - 1 });
    assert.deepEqual(renewalDecision(failed, NOW_MS + RENEWAL_RETRY_COOLDOWN_MS), { kind: "attempt" });
  });

  it("gives up for good after the maximum consecutive failures, however long it waits", () => {
    const history = Array.from({ length: MAX_CONSECUTIVE_RENEWAL_FAILURES }).reduce<typeof NO_RENEWAL_FAILURES>(
      (acc) => recordRenewal(acc, false, NOW_MS),
      NO_RENEWAL_FAILURES,
    );
    assert.deepEqual(renewalDecision(history, NOW_MS + 100 * ONE_HOUR_MS), { kind: "exhausted" });
  });

  it("allows one fewer failure than the cap to retry", () => {
    const history = { consecutiveFailures: MAX_CONSECUTIVE_RENEWAL_FAILURES - 1, lastFailureMs: NOW_MS };
    assert.deepEqual(renewalDecision(history, NOW_MS + RENEWAL_RETRY_COOLDOWN_MS), { kind: "attempt" });
  });

  it("resets on success", () => {
    const failed = recordRenewal(recordRenewal(NO_RENEWAL_FAILURES, false, NOW_MS), false, NOW_MS);
    assert.deepEqual(recordRenewal(failed, true, NOW_MS), NO_RENEWAL_FAILURES);
  });
});

describe("pickCredentials", () => {
  const valid = blob({});
  const expired = blob({ expiresAt: NOW_MS - ONE_HOUR_MS });
  const emptyItem = JSON.stringify({ claudeAiOauth: { accessToken: "", refreshToken: "", expiresAt: 0, scopes: [] } });

  // #3309: the service-only lookup returned the empty item while the user's own item held the login.
  it("prefers the valid login over an empty item, whichever order they come in", () => {
    assert.equal(pickCredentials([valid, emptyItem], NOW_MS), valid);
    assert.equal(pickCredentials([emptyItem, valid], NOW_MS), valid);
  });

  it("prefers a renewable token over an unusable one", () => {
    assert.equal(pickCredentials([emptyItem, expired], NOW_MS), expired);
  });

  it("prefers a valid token over an expired one", () => {
    assert.equal(pickCredentials([expired, valid], NOW_MS), valid);
  });

  it("keeps the earlier candidate on a tie", () => {
    const otherValid = blob({ accessToken: "other" });
    assert.equal(pickCredentials([valid, otherValid], NOW_MS), valid);
    assert.equal(pickCredentials([otherValid, valid], NOW_MS), otherValid);
  });

  it("still returns an unusable blob when nothing better exists, so its reason gets logged", () => {
    assert.equal(pickCredentials([null, emptyItem], NOW_MS), emptyItem);
  });

  it("skips missing reads", () => {
    assert.equal(pickCredentials([null, valid], NOW_MS), valid);
    assert.equal(pickCredentials([valid, null], NOW_MS), valid);
  });

  it("returns null when every read is missing or there are none", () => {
    assert.equal(pickCredentials([null, null], NOW_MS), null);
    assert.equal(pickCredentials([], NOW_MS), null);
  });
});

// #3865: the sandbox gets the access token, never the refresh token, and only while it is valid.
describe("validAccessToken", () => {
  it("returns the access token of a valid login", () => {
    assert.equal(validAccessToken(blob({}), NOW_MS), "sk-ant-oat");
  });

  it("returns null once the token is expired or inside the expiry margin", () => {
    assert.equal(validAccessToken(blob({ expiresAt: NOW_MS - ONE_HOUR_MS }), NOW_MS), null);
    assert.equal(validAccessToken(blob({ expiresAt: NOW_MS + ONE_SECOND_MS }), NOW_MS), null);
  });

  it("returns null for a missing, empty or non-string token", () => {
    [undefined, "", 42, null].forEach((accessToken) => assert.equal(validAccessToken(blob({ accessToken }), NOW_MS), null, String(accessToken)));
  });

  it("returns null for anything that is not a login", () => {
    ["", "not json", "[]", JSON.stringify({}), JSON.stringify({ claudeAiOauth: "x" })].forEach((raw) => assert.equal(validAccessToken(raw, NOW_MS), null, raw));
  });

  // spawn throws on a control character and puts the value in its message.
  it("returns null for a token that is not printable ASCII", () => {
    ["dummy\u0000example", "with space", "tab\there", "line\nbreak", "ünicode"].forEach((accessToken) => {
      assert.equal(validAccessToken(blob({ accessToken, expiresAt: NOW_MS + ONE_HOUR_MS }), NOW_MS), null, JSON.stringify(accessToken));
    });
  });

  it("never hands out the refresh token", () => {
    assert.notEqual(validAccessToken(blob({}), NOW_MS), "sk-ant-ort");
  });
});

// #3940: the CLI loads claude.ai connectors only for a token whose scopes it is told.
describe("validSandboxLogin", () => {
  const scopesOf = (scopes: unknown): readonly string[] | undefined => validSandboxLogin(blob({ scopes }), NOW_MS)?.scopes;

  it("returns the access token with the scopes recorded beside it, and nothing else", () => {
    const scopes = ["user:inference", "user:mcp_servers"];
    assert.deepEqual(validSandboxLogin(blob({ scopes }), NOW_MS), { accessToken: "sk-ant-oat", scopes });
  });

  it("keeps a login that records no usable list of scopes", () => {
    [undefined, null, "user:inference", 42, {}, []].forEach((scopes) => assert.deepEqual(scopesOf(scopes), [], JSON.stringify(scopes)));
  });

  it("drops entries that cannot be one scope", () => {
    assert.deepEqual(scopesOf(["user:inference", "", 42, null, "two scopes", "nul\u0000", "user:mcp_servers"]), ["user:inference", "user:mcp_servers"]);
  });

  it("returns null when the access token cannot be used, whatever the scopes", () => {
    const scopes = ["user:mcp_servers"];
    assert.equal(validSandboxLogin(blob({ scopes, expiresAt: NOW_MS - ONE_HOUR_MS }), NOW_MS), null);
    assert.equal(validSandboxLogin(blob({ scopes, accessToken: "" }), NOW_MS), null);
    assert.equal(validSandboxLogin("not json", NOW_MS), null);
  });
});

describe("settingsAuthCheck", () => {
  it("finds a key helper, an AWS credential hook, or an auth variable in env", () => {
    [
      { apiKeyHelper: "~/bin/key.sh" },
      { awsAuthRefresh: "aws sso login" },
      { awsCredentialExport: "~/bin/aws.sh" },
      { env: { ANTHROPIC_API_KEY: "k" } },
      { env: { CLAUDE_CODE_USE_VERTEX: "1" } },
      { env: { anthropic_profile: "work" } },
    ].forEach((settings) => assert.equal(settingsAuthCheck(JSON.stringify(settings)), "selects-other-auth", JSON.stringify(settings)));
  });

  it("is clear for other settings, other env, or an empty helper", () => {
    ["{}", JSON.stringify({ env: { DISABLE_TELEMETRY: "1" } }), JSON.stringify({ apiKeyHelper: "" }), JSON.stringify({ apiKeyHelper: 1 })].forEach((text) =>
      assert.equal(settingsAuthCheck(text), "clear", text),
    );
  });

  it("tells absence apart from text it cannot judge", () => {
    assert.equal(settingsAuthCheck(null), "absent");
    ["not json", "{", "[]", "null", "1"].forEach((text) => assert.equal(settingsAuthCheck(text), "unparseable", text));
  });
});

describe("readBestCredentials", () => {
  const READ_AT_MS = 1_000_000_000_000;
  const now = (): number => READ_AT_MS;
  const LATER_MS = READ_AT_MS + 60 * 60 * ONE_SECOND_MS;
  const login = (accessToken: string, expiresAt: number): string => JSON.stringify({ claudeAiOauth: { accessToken, refreshToken: "r", expiresAt } });
  const reading = (text: string | null) => async (): Promise<string | null> => text;

  it("prefers the first store when both are valid", async () => {
    assert.equal(await readBestCredentials([reading(login("keychain", LATER_MS)), reading(login("file", LATER_MS))], now), login("keychain", LATER_MS));
  });

  it("takes the file when the Keychain is empty or expired", async () => {
    assert.equal(await readBestCredentials([reading(null), reading(login("file", LATER_MS))], now), login("file", LATER_MS));
    assert.equal(await readBestCredentials([reading(login("old", READ_AT_MS)), reading(login("file", LATER_MS))], now), login("file", LATER_MS));
  });

  it("keeps an expired renewable login rather than nothing", async () => {
    assert.equal(await readBestCredentials([reading(null), reading(login("old", READ_AT_MS))], now), login("old", READ_AT_MS));
  });

  it("is null when no store has anything", async () => {
    assert.equal(await readBestCredentials([reading(null), reading(null)], now), null);
  });
});

describe("credentialStoreKind", () => {
  it("reads the Keychain on macOS", () => {
    assert.equal(credentialStoreKind("darwin"), "keychain");
  });

  it("reads the credentials file everywhere else", () => {
    const others: (typeof process.platform)[] = ["linux", "win32", "freebsd"];
    others.forEach((platform) => assert.equal(credentialStoreKind(platform), "file"));
  });
});

describe("renewalEnv", () => {
  it("drops the OAuth variable, which the CLI would use instead of renewing", () => {
    assert.deepEqual(renewalEnv({ PATH: "/bin", CLAUDE_CODE_OAUTH_TOKEN: "server-wide" }, "linux"), { PATH: "/bin" });
  });

  it("keeps the config paths that pick which login is renewed", () => {
    const env = renewalEnv({ CLAUDE_CONFIG_DIR: "/cfg", HOME: "/home/user" }, "linux");
    assert.deepEqual(env, { CLAUDE_CONFIG_DIR: "/cfg", HOME: "/home/user" });
  });

  it("on Windows, drops the variable under any spelling of its name", () => {
    assert.deepEqual(renewalEnv({ Path: "C:\\bin", claude_code_oauth_token: "server-wide" }, "win32"), { Path: "C:\\bin" });
  });

  it("drops every variable the CLI would authenticate with before the stored login", () => {
    const hostEnv = {
      PATH: "/bin",
      ANTHROPIC_API_KEY: "k",
      ANTHROPIC_AUTH_TOKEN: "t",
      CLAUDE_CODE_USE_BEDROCK: "1",
      CLAUDE_CODE_USE_VERTEX: "1",
      CLAUDE_CODE_USE_FOUNDRY: "1",
    };
    assert.deepEqual(renewalEnv(hostEnv, "linux"), { PATH: "/bin" });
    assert.deepEqual(renewalEnv({ Path: "C:\\bin", anthropic_auth_token: "t", Claude_Code_Use_Bedrock: "1" }, "win32"), { Path: "C:\\bin" });
  });

  // An allowlist on purpose: a variable nobody listed here is dropped, even a harmless one.
  it("keeps only what the CLI needs to start and reach the network", () => {
    const hostEnv = { PATH: "/bin", LC_ALL: "C", https_proxy: "http://p", ANTHROPIC_PROFILE: "work", ANTHROPIC_FEDERATION_RULE_ID: "r", SOMETHING_NEW: "x" };
    assert.deepEqual(renewalEnv(hostEnv, "linux"), { PATH: "/bin", LC_ALL: "C", https_proxy: "http://p" });
  });

  it("matches the listed names ignoring case on Windows only", () => {
    assert.deepEqual(renewalEnv({ path: "/bin", lc_all: "C" }, "win32"), { path: "/bin", lc_all: "C" });
    assert.deepEqual(renewalEnv({ path: "/bin" }, "linux"), {});
  });

  it("drops unset variables and leaves the input alone", () => {
    const hostEnv = { PATH: "/bin", UNSET: undefined, CLAUDE_CODE_OAUTH_TOKEN: "server-wide" };
    assert.deepEqual(renewalEnv(hostEnv, "linux"), { PATH: "/bin" });
    assert.equal(hostEnv.CLAUDE_CODE_OAUTH_TOKEN, "server-wide");
  });
});

describe("classifyCredentials — a token that could not be handed over", () => {
  const READ_AT_MS = 1_000_000_000_000;
  const LATER_MS = READ_AT_MS + 60 * 60 * ONE_SECOND_MS;
  const login = (accessToken: string): string => JSON.stringify({ claudeAiOauth: { accessToken, refreshToken: "r", expiresAt: LATER_MS } });

  it("is renewable, not valid, so it never outranks a usable login", () => {
    assert.equal(classifyCredentials(login("bad token"), READ_AT_MS).kind, "expired");
    assert.equal(pickCredentials([login("bad token"), login("good")], READ_AT_MS), login("good"));
  });
});

describe("keychainOrFileReader", () => {
  const READ_AT_MS = 1_000_000_000_000;
  const LATER_MS = READ_AT_MS + 60 * 60 * ONE_SECOND_MS;
  const login = (accessToken: string): string => JSON.stringify({ claudeAiOauth: { accessToken, refreshToken: "r", expiresAt: LATER_MS } });
  const reader = (keychain: string | null, file: string | null) =>
    keychainOrFileReader({ readKeychain: async () => keychain, readFile: async () => file, nowMs: () => READ_AT_MS });

  it("prefers the Keychain when both are valid, and takes the file when the Keychain has nothing", async () => {
    assert.equal(await reader(login("keychain"), login("file"))(), login("keychain"));
    assert.equal(await reader(null, login("file"))(), login("file"));
  });

  it("keeps a usable file over a malformed Keychain token", async () => {
    assert.equal(await reader(login("bad token"), login("file"))(), login("file"));
  });
});

describe("ownFileLogin", () => {
  const login = (accessToken: string, refreshToken: string): string => JSON.stringify({ claudeAiOauth: { accessToken, refreshToken } });
  const read = (file: string | null, ...defaultLogins: (string | null)[]) =>
    ownFileLogin(
      async () => file,
      async () => defaultLogins,
    );

  it("ignores a file that shares either token with the default login", async () => {
    assert.equal(await read(login("a", "r"), login("a", "r")), null);
    assert.equal(await read(login("a", "r"), login("a", "r-rotated")), null);
    assert.equal(await read(login("a", "r"), login("a-renewed", "r")), null);
  });

  it("keeps the profile's own file login", async () => {
    const own = login("own", "own-refresh");
    assert.equal(await read(own, login("a", "r")), own);
    assert.equal(await read(own, null), own);
    assert.equal(await read(own, "not json"), own);
  });

  it("does not take two empty or missing tokens for a shared one", async () => {
    const withoutRefresh = login("own", "");
    assert.equal(await read(withoutRefresh, login("a", "")), withoutRefresh);
    assert.equal(await read("{}", "{}"), "{}");
  });

  it("compares with every default login, not only the first", async () => {
    assert.equal(await read(login("b", "r2"), login("a", "r"), null, login("b", "r2")), null);
  });

  it("rejects when the default logins cannot be read", async () => {
    const locked = (): Promise<never> => Promise.reject(new Error("locked"));
    await assert.rejects(
      ownFileLogin(async () => login("a", "r"), locked),
      /locked/,
    );
  });

  it("does not look the default login up when there is no file", async () => {
    const neverRead = (): Promise<never> => assert.fail("the default login was read");
    assert.equal(await ownFileLogin(async () => null, neverRead), null);
  });
});
