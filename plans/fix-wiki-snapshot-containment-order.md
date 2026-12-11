# Wiki snapshot paths: check containment before touching the disk (#3821)

## Problem

`historyDirForRead` and `writeSnapshotFile` in
`packages/mulmoclaude/server/workspace/wiki-pages/snapshot.ts` `lstat` the raw
`historyDir(slug)` before `historyRelPath` checks that the slug stays inside the
workspace. A slug that climbs out is therefore looked at outside the workspace
first. Code scanning reports this as `js/path-injection` (#565).

The routes reject such slugs with `isSafeSlug`, so no request reaches it today.

## Change

- Add `containedHistoryDir(slug, opts)`: `path.join(root, historyRelPath(slug, opts))`.
  It throws for an escaping slug before any filesystem call.
- Use it for the `historyDirIsSafe` check in both the read and the write paths.

## Behaviour

- A valid slug: unchanged. The joined path is the same.
- An escaping slug: every operation (append, list, read, GC) now throws "outside the workspace root".
  Before, an outside path that existed as a non-directory made reads return no history.

## Test

`test_snapshotConfinement.ts` gets a slug that climbs out to an outside file. All four
operations reject with "outside the workspace root", and the outside tree is untouched.
Against the old code the append already fails differently: it throws "history dir is a
symlink or non-directory (<outside>/a-file)", which shows the outside path was `lstat`ed
before the containment check.
