# fix: markdown-utils keeps the leading `/` of an absolute basePath (#3894)

## Problem

`resolveWorkspacePath` drops empty segments from `basePath` and joins without the root, so a
document at an absolute path (`/Users/me/proj/docs`) resolves `./images/a.png` to the
workspace-relative `Users/me/proj/docs/images/a.png`. MulmoTerminal opens documents outside its
workspace by absolute path, so its Canvas view shows none of their relative images
(receptron/mulmoterminal#4168).

## Change

- `resolveWorkspacePath`: when `basePath` starts with `/` and the ref is not rooted, prefix the
  result with `/`. The segment arithmetic moves to `resolveSegments`, unchanged.
- A rooted ref (`/images/a.png`) keeps meaning workspace-root, whatever `basePath` is.
- A Windows `basePath` (`C:/Users/...`) already kept its drive segment, so it is not touched.

## Verification

- New cases in `packages/mulmoclaude/test/utils/image/test_rewriteMarkdownImageRefs.ts`; they fail
  against the old resolver.
- Old vs new over generated `basePath` / ref pairs (markdown and `<img>`): identical whenever
  `basePath` is not absolute or the ref is rooted; otherwise the new result is the old one with
  the leading `/` restored.

## Out of scope

The host's raw route deciding whether to serve that absolute path is the host's call
(MulmoTerminal does it in its own PR).
