# fix: PDF images of a document outside the workspace (#3908)

## Problem

The PDF route refuses an absolute `baseDir` (and one with a `..` segment), then fell back to the default documents folder (`WORKSPACE_DIRS.markdowns`) and resolved the document's relative images there. A same-named file in that folder ended up in the PDF. Since #3906 the views send an absolute `baseDir` for every document outside the workspace, including one directly under `/`.

## Decision (option 1 of the issue)

- `inlineSourceDir` returns `null` for a refused folder instead of the default. An absent folder still means the default (chat callers).
- `imageWorkspaceRelPath` leaves a relative value unresolved when there is no folder. A `/`-rooted value still resolves against the workspace root.
- An unresolved image stays as it was in the HTML, the same as any other image the PDF cannot read.

Not done: converting an absolute folder that points inside the workspace into a workspace path (option 2), and reading images outside the workspace (option 3, which widens what the PDF route reads).

## Tests

`packages/mulmoclaude/test/routes/test_pdfInlineImages.ts`: for each refused folder (absolute, `/`, `..`), relative refs are left alone even when the default folder holds a same-named file, and `/`-rooted refs still inline. The two tests that pinned the fallback are replaced.
