// Which package file in the workspace an agent named: workspace-relative or absolute, answered as an
// absolute path. Anything outside the workspace is refused here; a link inside it that leads out is the
// caller's check, since that needs the disk.
import path from "node:path";

export type WorkspacePackageFile = { ok: true; absolute: string } | { ok: false; error: string };

const PACKAGE_FILE_SUFFIX = ".tgz";

const isInside = (file: string, root: string): boolean => {
  const relative = path.relative(root, file);
  const leavesRoot = relative === ".." || relative.startsWith(`..${path.sep}`);
  return relative !== "" && !leavesRoot && !path.isAbsolute(relative);
};

/** The absolute path of the `.tgz` an agent named in `workspace`, or why it cannot be installed. */
export function workspacePackageFile(input: unknown, workspace: string): WorkspacePackageFile {
  const named = typeof input === "string" ? input.trim() : "";
  if (named === "") return { ok: false, error: "`path` is required: the .tgz that `npm pack` wrote, inside the workspace" };
  if (named.includes("\0")) return { ok: false, error: "`path` contains a NUL byte" };
  if (!named.endsWith(PACKAGE_FILE_SUFFIX)) return { ok: false, error: `\`path\` must name a ${PACKAGE_FILE_SUFFIX} package file: ${named}` };
  const root = path.resolve(workspace);
  const absolute = path.resolve(root, named);
  if (!isInside(absolute, root)) return { ok: false, error: `\`path\` must be inside the workspace: ${named}` };
  return { ok: true, absolute };
}
