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

describe("useWelcome", () => {
  it("does not reopen when the first-run read answers after the user closed it", async () => {
    const gate: { release: () => void } = { release: () => undefined };
    const held = new Promise<void>((resolve) => (gate.release = resolve));
    const original = globalThis.fetch;
    const originalNavigator = globalThis.navigator;
    Object.defineProperty(globalThis, "navigator", { value: { webdriver: false }, configurable: true });
    globalThis.fetch = async (_input, init) => {
      if (init?.method === "PUT") return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
      await held;
      return new Response(JSON.stringify({ settings: { extraAllowedTools: [] } }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    try {
      const { useWelcome } = await import("../../src/composables/useWelcome");
      const welcome = useWelcome();
      const pending = welcome.showIfDue();
      welcome.show();
      await welcome.finish();
      gate.release();
      await pending;
      assert.equal(welcome.open.value, false);
    } finally {
      globalThis.fetch = original;
      Object.defineProperty(globalThis, "navigator", { value: originalNavigator, configurable: true });
    }
  });
});
