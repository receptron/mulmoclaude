// Reading a request for a runtime plugin's file: which plugin, which version, which exact contents, and
// which file. Same shape as MulmoTerminal's, so a View loads under either host.

export interface RuntimePluginAssetRequest {
  pkg: string;
  version: string;
  /** Named by a leading `@<sha256>` segment: the page asks for exactly these bytes. */
  contentKey: string | null;
  subPath: string;
}

// The key sits in the PATH rather than a query so a View's relative imports inherit it: a page keeps
// every module it imported for its lifetime, by URL, and a reinstall can keep the name and version.
const CONTENT_KEY = /^[0-9a-f]{64}$/;
const CONTENT_KEY_SEGMENT = /^@([0-9a-f]{64})$/;

/** The content key a plugin's unpacked folder carries (its name is the package file's sha256), or
 *  undefined for a folder that is not one (a dev plugin's own directory). */
export const contentKeyOf = (folderName: string): string | undefined => (CONTENT_KEY.test(folderName) ? folderName : undefined);

const decodeOrNull = (value: string): string | null => {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
};

/** Express 5 hands a multi-segment wildcard as an array, one segment as a string, none as absent. */
function splatSegments(splat: unknown): unknown[] {
  if (Array.isArray(splat)) return splat;
  return typeof splat === "string" ? [splat] : [];
}

export function runtimePluginAssetRequest(params: { pkg?: unknown; version?: unknown; splat?: unknown }): RuntimePluginAssetRequest | null {
  if (typeof params.pkg !== "string" || typeof params.version !== "string") return null;
  const pkg = decodeOrNull(params.pkg);
  const version = decodeOrNull(params.version);
  const segments = splatSegments(params.splat);
  if (pkg === null || version === null || !segments.every((segment): segment is string => typeof segment === "string")) return null;
  const parts = segments.join("/").split("/");
  const keyed = CONTENT_KEY_SEGMENT.exec(parts[0] ?? "");
  const subPath = (keyed === null ? parts : parts.slice(1)).join("/");
  return subPath === "" ? null : { pkg, version, contentKey: keyed?.[1] ?? null, subPath };
}
