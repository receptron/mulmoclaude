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
  firstValidAccessToken,
  definesApiKeyHelper,
  validAccessToken,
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

// #3865: the sandbox gets the access token alone, and only while it is valid.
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

describe("definesApiKeyHelper", () => {
  it("is true for a settings file that sets one", () => {
    assert.equal(definesApiKeyHelper(JSON.stringify({ apiKeyHelper: "~/bin/key.sh" })), true);
  });

  it("is false for no file, no helper, an empty one, or unreadable text", () => {
    [null, "{}", JSON.stringify({ apiKeyHelper: "" }), JSON.stringify({ apiKeyHelper: 1 }), "not json", "[]"].forEach((text) =>
      assert.equal(definesApiKeyHelper(text), false, String(text)),
    );
  });
});

describe("firstValidAccessToken", () => {
  const READ_AT_MS = 1_000_000_000_000;
  const login = (accessToken: string, expiresAt: number): string => JSON.stringify({ claudeAiOauth: { accessToken, refreshToken: "r", expiresAt } });
  const LATER_MS = READ_AT_MS + 60 * 60 * ONE_SECOND_MS;

  it("takes the first source with a valid token", () => {
    assert.equal(firstValidAccessToken([login("keychain", LATER_MS), login("file", LATER_MS)], READ_AT_MS), "keychain");
  });

  it("falls back when the first source is empty or expired", () => {
    assert.equal(firstValidAccessToken([null, login("file", LATER_MS)], READ_AT_MS), "file");
    assert.equal(firstValidAccessToken([login("old", READ_AT_MS), login("file", LATER_MS)], READ_AT_MS), "file");
  });

  it("is null when no source is valid", () => {
    assert.equal(firstValidAccessToken([null, "not json", login("old", READ_AT_MS)], READ_AT_MS), null);
    assert.equal(firstValidAccessToken([], READ_AT_MS), null);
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

  it("keeps a lower-case name on Linux, where it is another variable", () => {
    assert.deepEqual(renewalEnv({ anthropic_api_key: "k" }, "linux"), { anthropic_api_key: "k" });
  });

  it("drops unset variables and leaves the input alone", () => {
    const hostEnv = { PATH: "/bin", UNSET: undefined, CLAUDE_CODE_OAUTH_TOKEN: "server-wide" };
    assert.deepEqual(renewalEnv(hostEnv, "linux"), { PATH: "/bin" });
    assert.equal(hostEnv.CLAUDE_CODE_OAUTH_TOKEN, "server-wide");
  });
});
