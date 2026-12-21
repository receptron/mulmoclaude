# MulmoScript stays inside the workspace while the sandbox is on

Follows `plans/fix-confine-workspace-writes.md`, which left MulmoScript generation, outputs, downloads and references for a separate change.

## Why

mulmocast reads and writes with plain `fs`, so it follows every link it meets. Saves and uploads already go through the core write helpers; generation, the files a script refers to, and the files served back did not.

## Rule (only while the agent is sandboxed)

- A stories folder that really lies outside the workspace is refused for every file found in it, downloads included (`refusesTarget` in the host's binding). An absolute `filePath` keeps the by-path rule presentDocument uses; generating from one outside the workspace is refused by the output-folder rule below.
- Once the context is built (which has read the script, `mulmo.config.json` and the translations) and before mulmocast generates anything, the plugin asks the new optional backend hook `refusesStory` with the output folders mulmocast will write into, the `mulmo.config.json` beside the script, and every `{ kind: "path" }` the script holds after the config is merged, resolved from the script's folder. The host refuses when a folder leads outside the workspace (a link out, or a link to nothing) or holds a link anywhere below it, and when a referenced file really lies outside. A referenced file that does not exist is left to mulmocast, which reads nothing.
- Asked in three places: `runStoryOp` (every single-script op), the movie pipeline and the PDF pipeline.
- Before the context is built, the same hook is asked about the `mulmo.config.json` beside the script alone (no folders): building the context parses that file, and a parse or schema error would carry part of its contents back to the caller. `buildConfinedContext` does both checks; the host's PDF route uses it too.
- In the same three places, when the new optional hook `confinesRenders` answers true, the context goes on in mulmocast's strict network mode. Its browser may then read files only from the script's folder and the output folders (compared after resolving links) and reach only mulmocast's template CDNs; without it, a page's `fetch("file://…")` reads any file on the host. The cost, accepted: while sandboxed, an HTML beat's images from other sites do not load and `vision` beats are refused.

## Not covered

- Check-then-use: a link planted after the check and before mulmocast writes is followed.
- A URL source mulmocast hands to ffmpeg; Node's `fetch` refuses `file:` URLs.
- Remotion scenes run under mulmocast's own scene network guard, which this change does not alter or test.
- A `mulmo.config.json` in the home folder, which mulmocast reads when the script's folder has none: the sandboxed agent cannot write there.
- presentDocument / presentHtml's absolute `path` reads, which follow `refusesTarget` as before.
- The host binding's wiring is not driven by a test: the module registers itself at import against the real workspace.
