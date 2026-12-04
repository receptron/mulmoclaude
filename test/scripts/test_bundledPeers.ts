import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { bundledPeerModules, describeBundledPeers, normalizeModuleId, requiredPeers, type PeerLocation } from "../../scripts/lib/bundledPeers.js";

const peer = (name: string, realDir: string | null = null): PeerLocation => ({ name, realDir });

describe("requiredPeers", () => {
  it("lists peerDependencies minus the optional ones", () => {
    const manifest = { peerDependencies: { vue: "^3", zod: "^4", three: "*" }, peerDependenciesMeta: { zod: { optional: true }, three: { optional: false } } };
    assert.deepEqual(requiredPeers(manifest), ["vue", "three"]);
  });

  it("returns nothing for a manifest without peers, or for something that is not a manifest", () => {
    [{}, { peerDependencies: null }, { peerDependencies: ["vue"] }, null, undefined, "x", 3, []].forEach((manifest) =>
      assert.deepEqual(requiredPeers(manifest), [], String(manifest)),
    );
  });

  it("treats a malformed peerDependenciesMeta as no meta", () => {
    [{ zod: true }, { zod: { optional: "yes" } }, "optional", null].forEach((meta) =>
      assert.deepEqual(requiredPeers({ peerDependencies: { zod: "^4" }, peerDependenciesMeta: meta }), ["zod"]),
    );
  });
});

describe("normalizeModuleId", () => {
  it("drops the virtual prefix and the query, and uses forward slashes", () => {
    assert.equal(normalizeModuleId("\0/a/b.js?commonjs-proxy"), "/a/b.js");
    assert.equal(normalizeModuleId("C:\\repo\\node_modules\\vue\\index.js"), "C:/repo/node_modules/vue/index.js");
    assert.equal(normalizeModuleId(""), "");
  });
});

describe("bundledPeerModules", () => {
  it("finds a peer under node_modules, scoped or not, nested or not", () => {
    const ids = ["/r/node_modules/three/build/three.module.js", "/r/node_modules/a/node_modules/@scope/pkg/x.js", "/r/src/index.ts"];
    assert.deepEqual(bundledPeerModules(ids, [peer("three"), peer("@scope/pkg")]), [
      { peer: "three", moduleId: ids[0] },
      { peer: "@scope/pkg", moduleId: ids[1] },
    ]);
  });

  it("finds a workspace peer by its real directory, on Windows paths too", () => {
    const found = bundledPeerModules(["C:\\repo\\packages\\common\\dist\\x.js"], [peer("@mulmoclaude/common", "C:\\repo\\packages\\common\\")]);
    assert.deepEqual(found, [{ peer: "@mulmoclaude/common", moduleId: "C:/repo/packages/common/dist/x.js" }]);
  });

  it("does not match a package whose name only starts with the peer's, nor a sibling directory", () => {
    const ids = ["/r/node_modules/vue-router/dist/x.js", "/r/node_modules/@scope/pkg-extra/x.js", "/repo/packages/common-utils/x.js"];
    assert.deepEqual(bundledPeerModules(ids, [peer("vue"), peer("@scope/pkg"), peer("@mulmoclaude/common", "/repo/packages/common")]), []);
  });

  it("skips the peers listed as bundled on purpose, and stylesheets", () => {
    const ids = ["/r/node_modules/gui-chat-protocol/dist/index.js", "/r/node_modules/@mulmocast/beat-editor/dist/lib/style.css"];
    assert.deepEqual(bundledPeerModules(ids, [peer("gui-chat-protocol"), peer("@mulmocast/beat-editor")], ["gui-chat-protocol"]), []);
  });

  it("allows only the named file when an allowed entry is a path inside the peer", () => {
    const ids = [
      "/r/node_modules/gui-chat-protocol/dist/index.js",
      "/r/node_modules/gui-chat-protocol/dist/vue.js",
      "/r/node_modules/gui-chat-protocol/dist/index.js.extra",
    ];
    assert.deepEqual(bundledPeerModules(ids, [peer("gui-chat-protocol")], ["gui-chat-protocol/dist/index.js"]), [
      { peer: "gui-chat-protocol", moduleId: ids[1] },
      { peer: "gui-chat-protocol", moduleId: ids[2] },
    ]);
  });

  it("finds nothing with no peers or no modules", () => {
    assert.deepEqual(bundledPeerModules([], [peer("vue")]), []);
    assert.deepEqual(bundledPeerModules(["/r/node_modules/vue/x.js"], []), []);
  });
});

describe("describeBundledPeers", () => {
  it("names each peer once, with its first module and how many more", () => {
    const lines = describeBundledPeers([
      { peer: "zod", moduleId: "/a.js" },
      { peer: "zod", moduleId: "/b.js" },
      { peer: "three", moduleId: "/c.js" },
    ]);
    assert.deepEqual(lines, ["zod: /a.js (+1 more)", "three: /c.js"]);
  });
});

describe("every plugin build runs the check", () => {
  const pluginsDir = path.join(import.meta.dirname, "..", "..", "packages", "plugins");
  const configs = readdirSync(pluginsDir)
    .map((name) => path.join(pluginsDir, name, "vite.config.ts"))
    .filter((file) => existsSync(file));

  it("finds the plugin configs", () => {
    assert.ok(configs.length > 0);
  });

  it("calls noBundledPeers in each vite.config.ts", () => {
    assert.deepEqual(
      configs.filter((file) => !readFileSync(file, "utf8").includes("noBundledPeers(")),
      [],
    );
  });
});
