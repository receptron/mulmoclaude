// Which package file in the workspace an agent named. The agent may run in the sandbox, where the
// workspace is mounted at another path, so a path is accepted workspace-relative or absolute in either
// coordinate system, and always answered in the host's. Anything outside the workspace is refused here;
// a link inside it that leads out is the caller's check, since that needs the disk.
import path from "node:path";

export interface WorkspaceRoots {
  /** The workspace as this server sees it. */
  host: string;
  /** The workspace as the sandbox sees it (POSIX). */
  container: string;
}

export type WorkspacePackageFile = { ok: true; absolute: string } | { ok: false; error: string };

const PACKAGE_FILE_SUFFIX = ".tgz";

/** The part under the sandbox's workspace, or null when `input` is not a path there. */
function underContainer(input: string, container: string): string | null {
  if (input === container) return "";
  return input.startsWith(`${container}/`) ? input.slice(container.length + 1) : null;
}

function hostPathOf(input: string, roots: WorkspaceRoots): string {
  const inContainer = underContainer(input, roots.container);
  if (inContainer !== null) return path.resolve(roots.host, ...inContainer.split("/"));
  return path.resolve(roots.host, input);
}

const isInside = (file: string, root: string): boolean => {
  const relative = path.relative(root, file);
  const leavesRoot = relative === ".." || relative.startsWith(`..${path.sep}`);
  return relative !== "" && !leavesRoot && !path.isAbsolute(relative);
};

/** The host path of the `.tgz` an agent named, or why it cannot be installed. */
export function workspacePackageFile(input: unknown, roots: WorkspaceRoots): WorkspacePackageFile {
  const named = typeof input === "string" ? input.trim() : "";
  if (named === "") return { ok: false, error: "`path` is required: the .tgz that `npm pack` wrote, inside the workspace" };
  if (named.includes("\0")) return { ok: false, error: "`path` contains a NUL byte" };
  if (!named.endsWith(PACKAGE_FILE_SUFFIX)) return { ok: false, error: `\`path\` must name a ${PACKAGE_FILE_SUFFIX} package file: ${named}` };
  const absolute = hostPathOf(named, roots);
  if (!isInside(absolute, path.resolve(roots.host))) return { ok: false, error: `\`path\` must be inside the workspace: ${named}` };
  return { ok: true, absolute };
}
