# refactor: prepareSandboxClaudeConfig under the 20-line limit (#3879)

`prepareSandboxClaudeConfig` (added in #3865) ran one line over the repo's 20-line function limit.

- Move the staging block (mkdtemp, the private `.claude.json` copy, the mounts, cleanup on failure) verbatim into `stageMounts`.
- No behaviour change: the block is moved unchanged, and the existing test that a failure removes the staging dir goes red when the cleanup is dropped.
- Out of scope: the orchestration functions that were already long before #3865 (listed in the issue).
