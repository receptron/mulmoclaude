// Vite plugin: fail the build when it bundles one of the package's required peers (#3275).

import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { bundledPeerModules, describeBundledPeers, requiredPeers, type PeerLocation } from "./bundledPeers.ts";

export interface NoBundledPeersOptions {
  /** What this build bundles on purpose: a required peer's name, or a path inside it such as
   *  `gui-chat-protocol/dist/index.js`. The vite config says why next to the list. */
  bundled?: string[];
}

/** The peer's directory as Node would find it from `root`: the nearest `node_modules/<name>`, realpath'd. */
function locatePeer(root: string, name: string): PeerLocation {
  const ancestors = (dir: string): string[] => (path.dirname(dir) === dir ? [dir] : [dir, ...ancestors(path.dirname(dir))]);
  const found = ancestors(root)
    .map((dir) => path.join(dir, "node_modules", name))
    .find((candidate) => existsSync(candidate));
  return { name, realDir: found === undefined ? null : realpathSync(found) };
}

export function noBundledPeers(options: NoBundledPeersOptions = {}): Plugin {
  const state: { packageName: string; peers: PeerLocation[] } = { packageName: "", peers: [] };
  return {
    name: "mulmoclaude:no-bundled-peers",
    apply: "build",
    configResolved(config) {
      const manifestPath = path.join(config.root, "package.json");
      const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
      state.packageName = typeof manifest === "object" && manifest !== null ? String(Reflect.get(manifest, "name") ?? manifestPath) : manifestPath;
      state.peers = requiredPeers(manifest).map((name) => locatePeer(config.root, name));
    },
    generateBundle(_output, bundle) {
      const moduleIds = Object.values(bundle).flatMap((item) => (item.type === "chunk" ? item.moduleIds : []));
      const found = bundledPeerModules(moduleIds, state.peers, options.bundled ?? []);
      if (found.length === 0) return;
      const lines = describeBundledPeers(found).map((line) => `  - ${line}`);
      this.error([`${state.packageName} bundles a required peer; add it to build.rollupOptions.external, or mark the peer optional:`, ...lines].join("\n"));
    },
  };
}
