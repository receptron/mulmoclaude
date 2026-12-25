# fix: a task checkbox click can edit the wrong line (#3920)

## Cause

`findTaskLines` counts tasks with a regular expression and `marked` renders them with its own rules. The callers only compare the two counts, so opposite disagreements in one document cancel out and the clicked index points at another line.

## Change

- `TASK_LINE` accepts the same mark characters as `marked`: `x`, `X`, a tab, a form feed, and any Unicode space. It also needs text after the brackets, as `marked` does, so an empty `- [ ]` no longer stops the other checkboxes from working.
- `toggleTaskAt` lexes the document before and after the edit with `marked` and returns `null` unless exactly the clicked task changed. Both callers already leave the document alone on `null`.

## Not changed

- The regular expression still counts task-shaped lines in indented code and HTML blocks, so such documents still refuse to toggle. That is safe and needs a different approach (mapping `marked` tokens to source lines).

## Tests

`packages/mulmoclaude/test/utils/markdown/test_taskList.ts`: each kind of space, each cancelling pair, and generated documents where every accepted toggle must change only the clicked task in the rendered HTML.
