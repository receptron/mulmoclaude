import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { followInstalledPlugins } from "../../src/composables/useInstalledPluginViewSync";
import { PUBSUB_CHANNELS } from "../../src/config/pubsubChannels";

describe("followInstalledPlugins", () => {
  it("syncs on the change event and on every connect, the first included", () => {
    const channels = new Map<string, () => void>();
    const connects: (() => void)[] = [];
    const syncs = { count: 0 };
    followInstalledPlugins(
      {
        subscribe: (channel, callback) => channels.set(channel, callback),
        onConnect: (handler) => connects.push(handler),
      },
      () => (syncs.count += 1),
    );
    assert.deepEqual([...channels.keys()], [PUBSUB_CHANNELS.installedPluginsChanged]);
    channels.get(PUBSUB_CHANNELS.installedPluginsChanged)?.();
    assert.equal(connects.length, 1);
    connects[0]?.();
    connects[0]?.();
    assert.equal(syncs.count, 3);
  });
});
