// What the user-installed plugin load remembers between reads of the ledger (#3703).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { RuntimePlugin } from "@mulmoclaude/core/runtime-plugins";
import { createInstalledPluginMemo } from "../../server/plugins/installedPluginMemo.ts";

const plugin = (name: string, cachePath: string): RuntimePlugin => ({
  name,
  version: "1.0.0",
  cachePath,
  definition: { type: "function", name: `${name}Tool`, description: "", parameters: { type: "object", properties: {}, required: [] } },
  execute: () => null,
  oauthCallbackAlias: null,
});

describe("createInstalledPluginMemo", () => {
  it("loads a folder once, so a reload does not run an unchanged plugin's setup again", async () => {
    const memo = createInstalledPluginMemo();
    const calls = { count: 0 };
    const load = () => {
      calls.count += 1;
      return Promise.resolve(plugin("p", "/cache/p/1.0.0/aaa"));
    };
    const first = await memo.load("/cache/p/1.0.0/aaa", load);
    const second = await memo.load("/cache/p/1.0.0/aaa", load);
    assert.equal(calls.count, 1);
    assert.equal(first, second);
  });

  it("loads new bytes of a version again: another folder is another plugin", async () => {
    const memo = createInstalledPluginMemo();
    const calls = { count: 0 };
    const load = (cachePath: string) => () => {
      calls.count += 1;
      return Promise.resolve(plugin("p", cachePath));
    };
    await memo.load("/cache/p/1.0.0/aaa", load("/cache/p/1.0.0/aaa"));
    await memo.load("/cache/p/1.0.0/bbb", load("/cache/p/1.0.0/bbb"));
    assert.equal(calls.count, 2);
  });

  it("does not remember a failed load, and forgets folders no longer in the ledger", async () => {
    const memo = createInstalledPluginMemo();
    const calls = { count: 0 };
    const failing = () => {
      calls.count += 1;
      return Promise.resolve(null);
    };
    await memo.load("/cache/bad", failing);
    await memo.load("/cache/bad", failing);
    assert.equal(calls.count, 2, "a failed load is tried again at the next read");
    const loads = { count: 0 };
    const ok = () => {
      loads.count += 1;
      return Promise.resolve(plugin("q", "/cache/q"));
    };
    await memo.load("/cache/q", ok);
    memo.retainOnly(new Set());
    await memo.load("/cache/q", ok);
    assert.equal(loads.count, 2, "a removed then reinstalled folder loads again");
  });

  it("answers which loaded plugins the ledger supplied at the last load, by unpacked folder", () => {
    const memo = createInstalledPluginMemo();
    memo.setInstalled([plugin("@a/one", "/cache/one"), plugin("@b/two", "/cache/two")]);
    assert.equal(memo.isInstalled(plugin("@a/one", "/cache/one")), true);
    assert.equal(memo.isInstalled(plugin("@a/one", "/presets/one")), false, "a preset sharing the name is not the installed one");
    memo.setInstalled([plugin("@b/two", "/cache/two")]);
    assert.equal(memo.isInstalled(plugin("@a/one", "/cache/one")), false);
  });
});
