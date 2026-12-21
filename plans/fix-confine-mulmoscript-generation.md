# MulmoScript stays inside the workspace while the sandbox is on

Follows `plans/fix-confine-workspace-writes.md`, which left MulmoScript generation, outputs, downloads and references for a separate change.

## Why

mulmocast reads and writes with plain `fs`, so it follows every link it meets. Saves and uploads already go through the core write helpers; generation, the files a script refers to, and the files served back did not.

## Rule (only while the agent is sandboxed)

- A stories folder that really lies outside the workspace is refused for every file found in it, downloads included (`refusesTarget` in the host's binding). An absolute `filePath` keeps the by-path rule presentDocument uses; generating from one outside the workspace is refused by the output-folder rule below.
- Before mulmocast reads or writes anything, the plugin asks the new optional backend hook `refusesStory` with the output folders mulmocast will write into and every `{ kind: "path" }` the script holds, resolved from the script's folder. The host refuses when a folder leads outside the workspace (a link out, or a link to nothing) or holds a link anywhere below it, and when a referenced file really lies outside. A referenced file that does not exist is left to mulmocast, which reads nothing.
- Asked in three places: `runStoryOp` (every single-script op), the movie pipeline and the PDF pipeline.

## Not covered

- Check-then-use: a link planted after the check and before mulmocast writes is followed.
- A URL source mulmocast hands to Chromium or ffmpeg; Node's `fetch` refuses `file:` URLs.
- presentDocument / presentHtml's absolute `path` reads, which follow `refusesTarget` as before.
- The host binding's wiring is not driven by a test: the module registers itself at import against the real workspace.
