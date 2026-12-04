import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { usePreflight } from "../../src/composables/usePreflight";

const answer = (level: string) => ({ checks: [{ id: "gemini", level, items: [] }] });

function stubFetch(impl: typeof globalThis.fetch): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  return () => {
    globalThis.fetch = original;
  };
}

describe("usePreflight", () => {
  it("keeps the newest read when an older one answers after it", async () => {
    const gate: { release: () => void } = { release: () => undefined };
    const held = new Promise<void>((resolve) => (gate.release = resolve));
    const calls = { count: 0 };
    const restore = stubFetch(async () => {
      calls.count += 1;
      const body = calls.count === 1 ? answer("error") : answer("ok");
      if (calls.count === 1) await held;
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    try {
      const { level, loaded, refresh } = usePreflight();
      const older = refresh();
      await refresh();
      gate.release();
      await older;
      assert.equal(loaded.value, true);
      assert.equal(level.value, "ok");
    } finally {
      restore();
    }
  });

  it("hides when any entry is malformed, rather than showing a green mark", async () => {
    const restore = stubFetch(
      async () =>
        new Response(JSON.stringify({ checks: [{ id: "invalid", level: "ok", items: [] }] }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    try {
      const { loaded, refresh } = usePreflight();
      await refresh();
      assert.equal(loaded.value, false);
    } finally {
      restore();
    }
  });

  it("hides on a failed read", async () => {
    const restore = stubFetch(async () => new Response(JSON.stringify({ error: "x" }), { status: 500, headers: { "Content-Type": "application/json" } }));
    try {
      const { loaded, refresh } = usePreflight();
      await refresh();
      assert.equal(loaded.value, false);
    } finally {
      restore();
    }
  });
});
