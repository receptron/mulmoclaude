import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planViewSync, viewAssetBase, viewKey, type ListedRuntimePlugin } from "../../src/tools/installedViewSync";

const listed = (toolName: string, version: string, contentKey?: string): ListedRuntimePlugin => ({
  name: `@me/${toolName}`,
  version,
  toolName,
  description: "",
  assetBase: `/api/plugins/runtime/%40me%2F${toolName}/${version}`,
  ...(contentKey === undefined ? {} : { contentKey }),
});

describe("installed View sync", () => {
  it("puts the content key in the asset path, and leaves a dev plugin's path alone", () => {
    assert.equal(viewAssetBase(listed("card", "1", "k1")), "/api/plugins/runtime/%40me%2Fcard/1/@k1");
    assert.equal(viewAssetBase(listed("card", "1")), "/api/plugins/runtime/%40me%2Fcard/1");
  });

  it("loads what is new or changed, keeps what is unchanged, drops what is gone", () => {
    const loaded = new Map([
      ["same", viewKey(listed("same", "1", "k"))],
      ["rebuilt", viewKey(listed("rebuilt", "1", "old"))],
      ["upgraded", viewKey(listed("upgraded", "1", "k"))],
      ["removed", viewKey(listed("removed", "1", "k"))],
    ]);
    const plan = planViewSync(loaded, [listed("same", "1", "k"), listed("rebuilt", "1", "new"), listed("upgraded", "2", "k"), listed("added", "1", "k")]);
    assert.deepEqual(
      plan.load.map((plugin) => plugin.toolName),
      ["rebuilt", "upgraded", "added"],
    );
    assert.deepEqual(plan.drop, ["removed"]);
  });

  it("has nothing to do when the list matches", () => {
    const now = [listed("card", "1", "k"), listed("dev", "dev")];
    assert.deepEqual(planViewSync(new Map(now.map((plugin) => [plugin.toolName, viewKey(plugin)])), now), { load: [], drop: [] });
  });
});
