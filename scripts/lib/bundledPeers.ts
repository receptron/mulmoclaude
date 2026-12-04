// Which required peers a plugin build bundled (#3275). A required peer is one the consumer provides,
// so a copy inside the bundle is a second instance — the duplicated three / mermaid of #3274.

export interface PeerLocation {
  name: string;
  /** The peer's real directory (workspace packages resolve outside node_modules), or null if not found. */
  realDir: string | null;
}

export interface BundledPeer {
  peer: string;
  moduleId: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const isOptional = (meta: unknown, name: string): boolean => isRecord(meta) && isRecord(meta[name]) && meta[name].optional === true;

/** The peers a manifest requires: `peerDependencies` minus those `peerDependenciesMeta` marks optional. */
export function requiredPeers(manifest: unknown): string[] {
  if (!isRecord(manifest) || !isRecord(manifest.peerDependencies)) return [];
  return Object.keys(manifest.peerDependencies).filter((name) => !isOptional(manifest.peerDependenciesMeta, name));
}

/** A module id as a forward-slash path, without Rollup's virtual-module prefix or a query string. */
export function normalizeModuleId(moduleId: string): string {
  const withoutPrefix = moduleId.startsWith("\0") ? moduleId.slice(1) : moduleId;
  const queryAt = withoutPrefix.indexOf("?");
  const pathPart = queryAt === -1 ? withoutPrefix : withoutPrefix.slice(0, queryAt);
  return pathPart.replaceAll("\\", "/");
}

// A stylesheet copied into the plugin's CSS is a second copy of bytes, not a second module instance.
const STYLESHEET = /\.(css|scss|sass|less|styl|pcss)$/;

function belongsTo(moduleId: string, peer: PeerLocation): boolean {
  if (moduleId.includes(`/node_modules/${peer.name}/`)) return true;
  if (peer.realDir === null) return false;
  const dir = normalizeModuleId(peer.realDir);
  return moduleId.startsWith(dir.endsWith("/") ? dir : `${dir}/`);
}

/** Whether `moduleId` is one of the files an `allowed` entry names: `<package>/<path>` under node_modules,
 *  the file itself or a folder above it. */
function isAllowedFile(moduleId: string, allowed: readonly string[]): boolean {
  return allowed.some((entry) => {
    const at = moduleId.lastIndexOf(`/node_modules/${entry}`);
    if (at === -1) return false;
    const rest = moduleId.slice(at + `/node_modules/${entry}`.length);
    return rest === "" || rest.startsWith("/");
  });
}

/** Every bundled module that belongs to a required peer and is not allowed. An `allowed` entry is a peer's
 *  name (the whole package) or a path inside it, such as `gui-chat-protocol/dist/index.js`, so a package's
 *  stateless root can be inlined while its shared entry stays checked. */
export function bundledPeerModules(moduleIds: readonly string[], peers: readonly PeerLocation[], allowed: readonly string[] = []): BundledPeer[] {
  const checked = peers.filter((peer) => !allowed.includes(peer.name));
  return moduleIds
    .map(normalizeModuleId)
    .filter((moduleId) => !STYLESHEET.test(moduleId) && !isAllowedFile(moduleId, allowed))
    .flatMap((moduleId) => checked.filter((peer) => belongsTo(moduleId, peer)).map((peer) => ({ peer: peer.name, moduleId })));
}

/** One line per peer: the peer and the first module of it that was bundled, with a count of the rest. */
export function describeBundledPeers(found: readonly BundledPeer[]): string[] {
  const byPeer = new Map<string, string[]>();
  found.forEach(({ peer, moduleId }) => byPeer.set(peer, [...(byPeer.get(peer) ?? []), moduleId]));
  const more = (count: number): string => (count > 0 ? ` (+${count} more)` : "");
  return [...byPeer].map(([peer, ids]) => `${peer}: ${ids[0]}${more(ids.length - 1)}`);
}
