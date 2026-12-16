// Browser pairing (#3855): while the Docker sandbox may run, the owner token
// goes only to a page load from a browser holding the pairing cookie.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cookieValue, decidePageAuth, pairingSetCookie, PAIRING_COOKIE_NAME, type PageAuthInput } from "../../server/api/auth/browserPairing.js";
import { readOrCreateBrowserKey } from "../../server/api/auth/browserKeyStore.js";
import { browserKeyPath, launchUrl, pairingUrl } from "../../server/utils/browser-key.mjs";
import { makeTempDir } from "../helpers/tempDir.js";

const KEY = "a".repeat(64);
const OTHER_KEY = "b".repeat(64);
const paired = `${PAIRING_COOKIE_NAME}=${KEY}`;

const input = (overrides: Partial<PageAuthInput> = {}): PageAuthInput => ({
  handoffOk: true,
  pairingRequired: true,
  target: "/",
  cookieHeader: undefined,
  browserKey: KEY,
  ...overrides,
});

describe("decidePageAuth — who gets the owner token", () => {
  it("embeds it for a paired browser", () => {
    assert.deepEqual(decidePageAuth(input({ cookieHeader: paired })), { kind: "serve", embedToken: true });
  });

  it("embeds it without pairing when no sandbox can run", () => {
    assert.deepEqual(decidePageAuth(input({ pairingRequired: false })), { kind: "serve", embedToken: true });
  });

  it("withholds it from an unpaired browser while the sandbox may run", () => {
    const unpaired = { kind: "serve", embedToken: false, reason: "unpaired" };
    assert.deepEqual(decidePageAuth(input()), unpaired);
    assert.deepEqual(decidePageAuth(input({ cookieHeader: `${PAIRING_COOKIE_NAME}=${OTHER_KEY}` })), unpaired);
    assert.deepEqual(decidePageAuth(input({ cookieHeader: `${PAIRING_COOKIE_NAME}=` })), unpaired);
    assert.deepEqual(decidePageAuth(input({ cookieHeader: `x${PAIRING_COOKIE_NAME}=${KEY}` })), unpaired);
  });

  it("pairs no browser when there is no key", () => {
    const decision = decidePageAuth(input({ browserKey: null, cookieHeader: `${PAIRING_COOKIE_NAME}=null`, target: "/?pair=null" }));
    assert.deepEqual(decision, { kind: "serve", embedToken: false, reason: "unpaired" });
  });

  it("keeps the #3627 refusal ahead of everything, pairing link included", () => {
    const refused = { kind: "serve", embedToken: false, reason: "handoff-refused" };
    assert.deepEqual(decidePageAuth(input({ handoffOk: false, cookieHeader: paired })), refused);
    assert.deepEqual(decidePageAuth(input({ handoffOk: false, target: `/?pair=${KEY}` })), refused);
    assert.deepEqual(decidePageAuth(input({ handoffOk: false, pairingRequired: false })), refused);
  });
});

describe("decidePageAuth — the pairing link", () => {
  it("redirects to the same page without the key", () => {
    assert.deepEqual(decidePageAuth(input({ target: `/?pair=${KEY}` })), { kind: "pair", location: "/" });
    assert.deepEqual(decidePageAuth(input({ target: `/chat/abc?x=1&pair=${KEY}&y=2` })), { kind: "pair", location: "/chat/abc?x=1&y=2" });
  });

  it("pairs even when pairing is not required yet, so a later sandbox finds the browser paired", () => {
    assert.equal(decidePageAuth(input({ pairingRequired: false, target: `/?pair=${KEY}` })).kind, "pair");
  });

  it("never redirects off the origin", () => {
    const decision = decidePageAuth(input({ target: `/.//evil.example/x?pair=${KEY}` }));
    assert.equal(decision.kind, "pair");
    if (decision.kind === "pair") assert.equal(decision.location, "/evil.example/x");
  });

  it("ignores a wrong key and applies the normal rule", () => {
    assert.deepEqual(decidePageAuth(input({ target: `/?pair=${OTHER_KEY}` })), { kind: "serve", embedToken: false, reason: "unpaired" });
    assert.deepEqual(decidePageAuth(input({ target: `/?pair=${OTHER_KEY}`, cookieHeader: paired })), { kind: "serve", embedToken: true });
  });

  it("ignores a target that is not origin-form", () => {
    assert.deepEqual(decidePageAuth(input({ target: `http://evil.example/?pair=${KEY}` })), { kind: "serve", embedToken: false, reason: "unpaired" });
    assert.deepEqual(decidePageAuth(input({ target: undefined })), { kind: "serve", embedToken: false, reason: "unpaired" });
  });
});

describe("cookieValue / pairingSetCookie", () => {
  it("finds one cookie among several", () => {
    assert.equal(cookieValue(`a=1; ${PAIRING_COOKIE_NAME}=${KEY};b=2`, PAIRING_COOKIE_NAME), KEY);
    assert.equal(cookieValue("a=1", PAIRING_COOKIE_NAME), null);
    assert.equal(cookieValue(undefined, PAIRING_COOKIE_NAME), null);
    assert.equal(cookieValue("", PAIRING_COOKIE_NAME), null);
  });

  it("sets an HttpOnly, Lax, site-wide cookie that outlives a restart", () => {
    const header = pairingSetCookie(KEY);
    assert.match(header, new RegExp(`^${PAIRING_COOKIE_NAME}=${KEY}; `));
    assert.match(header, /; Path=\/;/);
    assert.match(header, /; HttpOnly;/);
    assert.match(header, /; SameSite=Lax;/);
    const maxAge = Number(/Max-Age=(\d+)/.exec(header)?.[1]);
    assert.ok(maxAge > 0);
  });
});

describe("the browser key on disk", () => {
  it("is created once, 0600, outside any workspace, and then reused", () => {
    const home = makeTempDir("mulmo-browser-key-");
    const filePath = browserKeyPath(home);
    assert.equal(filePath, path.join(home, ".mulmoclaude", "browser-key"));
    const first = readOrCreateBrowserKey(filePath);
    assert.match(first, /^[0-9a-f]{64}$/);
    assert.equal(readOrCreateBrowserKey(filePath), first);
    assert.equal(readFileSync(filePath, "utf-8"), first);
    if (process.platform !== "win32") assert.equal(statSync(filePath).mode & 0o777, 0o600);
  });

  it("leaves a malformed file alone and says where it is", () => {
    const home = makeTempDir("mulmo-browser-key-");
    const filePath = browserKeyPath(home);
    mkdirSync(path.dirname(filePath), { recursive: true });
    writeFileSync(filePath, "not a key");
    assert.throws(() => readOrCreateBrowserKey(filePath), new RegExp(filePath.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")));
    assert.equal(readFileSync(filePath, "utf-8"), "not a key");
  });

  it("gives the launcher the pairing link once a key exists, the bare origin before", () => {
    const home = makeTempDir("mulmo-browser-key-");
    assert.equal(launchUrl("http://localhost:3001", home), "http://localhost:3001");
    const key = readOrCreateBrowserKey(browserKeyPath(home));
    assert.equal(launchUrl("http://localhost:3001", home), pairingUrl("http://localhost:3001", key));
    assert.equal(pairingUrl("http://localhost:3001", key), `http://localhost:3001/?pair=${key}`);
  });
});
