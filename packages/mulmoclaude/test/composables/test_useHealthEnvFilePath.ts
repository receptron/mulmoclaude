import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { nextGeminiEnvFilePath } from "../../src/composables/useHealth.js";

describe("nextGeminiEnvFilePath", () => {
  it("takes a path the server sends", () => {
    assert.equal(nextGeminiEnvFilePath("", "/home/u/.env"), "/home/u/.env");
    assert.equal(nextGeminiEnvFilePath("/old/.env", "/new/.env"), "/new/.env");
  });

  it("clears a kept path when the server reports none (a refused .env after a restart)", () => {
    assert.equal(nextGeminiEnvFilePath("/home/u/mulmoclaude/.env", null), "");
  });

  it("keeps the current value when the field is absent or malformed", () => {
    assert.equal(nextGeminiEnvFilePath("/home/u/.env", undefined), "/home/u/.env");
    assert.equal(nextGeminiEnvFilePath("/home/u/.env", 42), "/home/u/.env");
  });
});
