import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { welcomeIsDue } from "../../src/composables/useWelcome";

describe("welcomeIsDue", () => {
  it("is due once: until settings say welcomeShown", () => {
    assert.equal(welcomeIsDue({ settings: { extraAllowedTools: [] } }, false), true);
    assert.equal(welcomeIsDue({ settings: { extraAllowedTools: [], welcomeShown: false } }, false), true);
    assert.equal(welcomeIsDue({ settings: { extraAllowedTools: [], welcomeShown: true } }, false), false);
  });

  it("is not due for an unreadable answer, or under automation", () => {
    for (const config of [null, {}, { settings: null }, "x"]) assert.equal(welcomeIsDue(config, false), false, JSON.stringify(config));
    assert.equal(welcomeIsDue({ settings: { extraAllowedTools: [] } }, true), false);
  });
});
