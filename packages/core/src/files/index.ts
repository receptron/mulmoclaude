// Entry point for `@mulmoclaude/core/files` (server-only). The single source of
// truth for the safety-critical file primitives shared by the host, core, and
// plugins: atomic file I/O — tmp-write + rename, with the Windows retry loop —
// lives in exactly one place (#2399), and so does the realpath-based
// path-containment check (#2461). Internal-only helpers (isTransientRenameError,
// renameWithWindowsRetry) stay off this barrel and are imported from ./rename by tests.
export { writeFileAtomic, writeFileAtomicSync, type WriteAtomicOptions } from "./atomic.js";
export { writeJsonAtomic } from "./json.js";
export { isEnoent, resolveWithinRoot } from "./safe.js";
// Check-then-use that survives a path swapped mid-call (#3573): reads prove the opened handle, writes verify their staging file.
export {
  openVerifiedWithinScope,
  writeFileVerifiedInScope,
  createFileVerifiedInScope,
  appendFileVerifiedInScope,
  scopeRealpath,
  resolveExistingWithinRoot,
  realpathIfPresent,
  type VerifiedScope,
  type VerifiedFileHooks,
} from "./verified.js";
// What the host changes inside the workspace must stay inside it while the agent is sandboxed.
export {
  configureWorkspaceBoundary,
  isWorkspaceEscapeError,
  leadsOutsideWorkspace,
  workspaceEntryPath,
  workspaceFolderPath,
  type WorkspaceBoundary,
} from "./workspaceBoundary.js";
export {
  appendFileAtPath,
  assertAppendableAtPath,
  copyFileAtPath,
  copyFileAtPathSync,
  createFileAtPath,
  readTextAtPath,
  readTextAtPathSync,
  writeFileAtPath,
} from "./workspaceWrite.js";
// The sync containment and whole-file read, for callers that cannot await.
export { isInsideRoot, isWithinRoot, realpathSyncOrNull } from "./containment.js";
export { assertSameFolder, reachedFolderId } from "./folderIdentity.js";
export { readTextWithinRoot, readTextWithinRootSync } from "./withinRoot.js";
export { toPosixRelPath, joinPosixRelPath } from "./relPath.js";
export { canonicalRoot } from "./root.js";
// presentDocument / presentHtml's `path` argument: resolving a caller-supplied
// file path, and serving a page that is not an artifact. Both hosts share these
// so one tool call cannot mean two different things.
export {
  resolveByPath,
  existsAsFile,
  createByPathFileOps,
  openResolvedFile,
  MARKDOWN_EXTENSIONS,
  HTML_EXTENSIONS,
  type ByPathFileOps,
  type ByPathOptions,
  type RefusesTarget,
} from "./byPath.js";
export { resolveHtmlFileRequestPath } from "./htmlFileRequest.js";
