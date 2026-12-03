// Pure helpers used by FilesView to decide how to handle a click on
// an <a> inside rendered markdown. Kept free of DOM types so it can
// be exhaustively unit-tested.
//
// The two shipped functions are:
//
//   - isExternalHref(href): should this click escape to the browser?
//   - resolveWorkspaceLink(currentFile, href): resolve a markdown
//     href to a workspace-relative path the file viewer can open.

import { stripFragmentAndQuery, normalizeWorkspacePath } from "./posixPath";

// --- External URL detection ---------------------------------------

// Return true when `href` points at something that isn't inside the
// workspace (http/https/mailto/tel/custom schemes, protocol-relative
// URLs). The file viewer uses this to decide whether to let the
// default browser behaviour take over.
export function isExternalHref(href: string): boolean {
  if (!href) return true;
  // Protocol-relative (//example.com/foo) → external.
  if (href.startsWith("//")) return true;
  // Fast-path for the common schemes.
  if (href.startsWith("http://") || href.startsWith("https://") || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("ftp://")) {
    return true;
  }
  // Generic scheme detection: any "scheme:" prefix where the colon
  // comes before the first slash is an external URL. Avoid a regex
  // so we don't trip sonarjs/slow-regex.
  const colonIdx = href.indexOf(":");
  if (colonIdx > 0) {
    const slashIdx = href.indexOf("/");
    if (slashIdx === -1 || slashIdx > colonIdx) return true;
  }
  return false;
}

// --- Workspace link resolution ------------------------------------

// Given the workspace-relative path of the file currently being
// viewed (`currentFilePath`, e.g. "summaries/topics/refactoring.md")
// and the raw href of a clicked link, return the resolved workspace-
// relative path of the target file, or null if the link:
//
//   - is external (handled by the browser instead)
//   - is an anchor-only link (scroll, let the browser handle it)
//   - would escape the workspace root via "../"
//   - is empty or a pure query/fragment
//
// `#fragment` / `?query` suffixes are stripped — the file viewer
// only navigates by path.
export function resolveWorkspaceLink(currentFilePath: string, href: string): string | null {
  if (!href) return null;
  if (isExternalHref(href)) return null;
  if (href.startsWith("#")) return null;

  // Strip #fragment and ?query BEFORE joining so a pure-query href
  // like "?foo=1" isn't smuggled into the current directory and
  // resolved to the parent.
  const cleaned = stripFragmentAndQuery(href);
  if (cleaned.length === 0) return null;

  // Workspace-absolute (starts with a single "/"): strip the slash
  // and treat the rest as workspace-relative.
  let joined: string;
  const currentDir = posixDirname(currentFilePath);
  if (cleaned.startsWith("/")) {
    joined = cleaned.slice(1);
  } else if (currentDir !== "" && cleaned.startsWith(`${currentDir}/`)) {
    // A link that spells out its own folder (`config/helps/x.md` inside `config/helps/`) is written from
    // the workspace root, as agent-facing docs write them, not nested under that folder again.
    joined = cleaned;
  } else {
    joined = currentDir === "" ? cleaned : `${currentDir}/${cleaned}`;
  }

  return normalizeWorkspacePath(joined);
}

// If `resolvedPath` points at a chat session log (e.g.
// `chat/abc-123.jsonl`), return the session id. Used by the file
// viewer to recognise when a clicked markdown link should switch
// the active chat instead of opening the raw jsonl as a file.
//
// Nested paths under `chat/` (e.g. `chat/subdir/foo.jsonl`) return
// null — session ids cannot contain slashes, and we don't want to
// mis-identify unrelated files.
export function extractSessionIdFromPath(resolvedPath: string): string | null {
  const CHAT_PREFIX = "chat/";
  const JSONL_SUFFIX = ".jsonl";
  if (!resolvedPath.startsWith(CHAT_PREFIX)) return null;
  if (!resolvedPath.endsWith(JSONL_SUFFIX)) return null;
  const sessionId = resolvedPath.slice(CHAT_PREFIX.length, resolvedPath.length - JSONL_SUFFIX.length);
  if (sessionId.length === 0) return null;
  if (sessionId.includes("/")) return null;
  return sessionId;
}

// POSIX-style dirname. The file viewer always uses "/" separators
// so we don't need to worry about Windows paths.
function posixDirname(path: string): string {
  const i = path.lastIndexOf("/");
  return i === -1 ? "" : path.slice(0, i);
}
