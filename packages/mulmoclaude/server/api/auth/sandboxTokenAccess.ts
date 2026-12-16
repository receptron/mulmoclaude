// Which `/api/*` requests the sandbox token may make (#3855). Code in the Docker
// sandbox runs next to an agent that reads untrusted text, so its token reaches
// only what that code calls; everything else — secrets, settings, shutdown — is
// refused. An allow list, so a route added later stays closed until listed. Pure.

import { API_ROUTES } from "../../../src/config/apiRoutes.js";
import { isReadMethod, type ApiRequestLine } from "./bearerExemption.js";

export interface SandboxRoute {
  method: string;
  /** Absolute (`/api/...`), with `:param` segments, as `API_ROUTES` spells it. */
  url: string;
}

const API_MOUNT = "/api";
const POST = "POST";
const GET = "GET";

const post = (url: string): SandboxRoute => ({ method: POST, url });

export const SANDBOX_FIXED_ROUTES: readonly SandboxRoute[] = [
  // The MCP broker (`server/agent/mcp-server.ts`) and its start beacon.
  post(API_ROUTES.agent.internal.toolResult),
  post(API_ROUTES.mcp.brokerReady),
  post(API_ROUTES.mcp.brokerStarting),
  post(API_ROUTES.mcpTools.invoke),
  post(API_ROUTES.plugins.runtimeDispatch),
  API_ROUTES.skills.list,
  API_ROUTES.skills.detail,
  API_ROUTES.skills.create,
  API_ROUTES.skills.update,
  API_ROUTES.skills.remove,
  // The workspace hooks (`server/workspace/hooks/`).
  post(API_ROUTES.hooks.log),
  post(API_ROUTES.wiki.internalSnapshot),
  post(API_ROUTES.config.refresh),
  // What the shipped helps tell the agent to call itself: the bug-report step
  // and the status reads of `error-recovery.md` / `bug-report-faq.md`, and the
  // scheduler overrides `scheduling.md` has it set (an agent-managed file).
  { method: GET, url: API_ROUTES.diagnosticsReport },
  { method: GET, url: API_ROUTES.health },
  { method: GET, url: API_ROUTES.sandbox },
  { method: "PUT", url: API_ROUTES.config.schedulerOverrides },
];

/** The built-in tools' endpoints, which the broker POSTs each tool call to. */
export const sandboxToolRoutes = (toolEndpoints: readonly string[]): SandboxRoute[] => toolEndpoints.map(post);

const relativeToApiMount = (url: string): string => (url.startsWith(`${API_MOUNT}/`) ? url.slice(API_MOUNT.length) : url);

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

// Split on the RAW `/`, as Express does, so an encoded `/` stays inside one
// segment. Null for an undecodable or dot segment: refused, never guessed.
function requestSegments(rawPath: string): string[] | null {
  const raw = rawPath.split("/").slice(1);
  const trimmed = raw.length > 1 && raw.at(-1) === "" ? raw.slice(0, -1) : raw;
  const decoded = trimmed.map(decodeSegment);
  if (decoded.some((segment) => segment === null || segment === "" || segment === "." || segment === "..")) return null;
  return decoded.filter((segment): segment is string => segment !== null);
}

// Express matches the static part case-insensitively; a `:param` takes any one segment.
const segmentMatches = (pattern: string, actual: string): boolean => pattern.startsWith(":") || pattern.toLowerCase() === actual.toLowerCase();

// HEAD reaches the GET handler in Express, so a GET route admits it too.
const methodMatches = (routeMethod: string, method: string): boolean => routeMethod === method || (routeMethod === GET && isReadMethod(method));

function routeMatches(route: SandboxRoute, method: string, segments: readonly string[]): boolean {
  if (!methodMatches(route.method, method)) return false;
  const pattern = relativeToApiMount(route.url).split("/").slice(1);
  return pattern.length === segments.length && pattern.every((part, index) => segmentMatches(part, segments[index] ?? ""));
}

/** Whether the sandbox token may make this `/api` request (path relative to the mount). */
export function isSandboxApiRequest(request: ApiRequestLine, routes: readonly SandboxRoute[]): boolean {
  const segments = requestSegments(request.path);
  if (segments === null) return false;
  return routes.some((route) => routeMatches(route, request.method, segments));
}
