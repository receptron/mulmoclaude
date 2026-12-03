import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { contentKeyOf, runtimePluginAssetRequest } from "../../server/plugins/runtimePluginAssetRequest.js";

const KEY = "a".repeat(64);

describe("runtimePluginAssetRequest", () => {
  it("reads a keyed and an unkeyed request, for every splat shape Express hands over", () => {
    assert.deepEqual(runtimePluginAssetRequest({ pkg: "%40me%2Fcard", version: "0.1.0", splat: [`@${KEY}`, "dist", "vue.js"] }), {
      pkg: "@me/card",
      version: "0.1.0",
      contentKey: KEY,
      subPath: "dist/vue.js",
    });
    assert.deepEqual(runtimePluginAssetRequest({ pkg: "card", version: "0.1.0", splat: "dist/style.css" }), {
      pkg: "card",
      version: "0.1.0",
      contentKey: null,
      subPath: "dist/style.css",
    });
  });

  it("does not take a segment that only looks like a key", () => {
    for (const segment of [`@${KEY.slice(1)}`, `@${KEY}0`, `@${"A".repeat(64)}`, KEY]) {
      const request = runtimePluginAssetRequest({ pkg: "card", version: "1", splat: [segment, "x.js"] });
      assert.equal(request?.contentKey, null, segment);
      assert.equal(request?.subPath, `${segment}/x.js`, segment);
    }
  });

  it("refuses what names no file, or cannot be decoded", () => {
    for (const params of [
      { pkg: "card", version: "1", splat: undefined },
      { pkg: "card", version: "1", splat: [] },
      { pkg: "card", version: "1", splat: [`@${KEY}`] },
      { pkg: "%E0%A4%A", version: "1", splat: "x.js" },
      { pkg: "card", version: "%", splat: "x.js" },
      { pkg: 1, version: "1", splat: "x.js" },
      { pkg: "card", version: "1", splat: [1] },
    ]) {
      assert.equal(runtimePluginAssetRequest(params), null, JSON.stringify(params));
    }
  });
});

describe("contentKeyOf", () => {
  it("is the folder name only when it is a sha256", () => {
    assert.equal(contentKeyOf(KEY), KEY);
    for (const name of ["my-plugin", "", KEY.toUpperCase(), `${KEY}x`]) assert.equal(contentKeyOf(name), undefined, name);
  });
});
