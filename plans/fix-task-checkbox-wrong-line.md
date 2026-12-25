# fix: a task checkbox click can edit the wrong line (#3920)

## Cause

`findTaskLines` counts tasks with a regular expression and `marked` renders them with its own rules. The callers only compared the two counts, so opposite disagreements in one document cancelled out and the clicked index pointed at another line. Sanitising and raw HTML checkboxes can also make the page differ from what `marked` parsed.

## Change

- New `toggleClickedTask` (`@mulmoclaude/markdown-utils/markdown/taskToggle`): it edits the source, renders the edited source with the caller's own renderer, and returns the edit only if the clicked checkbox is the one that changed. The markdown plugin's view and the wiki both use it instead of their own copies of the count check.
- The source line is tried counting from the top and from the bottom, so a task-shaped line in a code or HTML block on one side of the clicked task no longer blocks it.
- `TASK_LINE` accepts the same mark characters as `marked`: `x`, `X`, a tab, a form feed, and any Unicode space. It also needs text after the brackets, as `marked` does.
- `toggleTaskAt` keeps its meaning: it toggles the n-th line the walker finds.

## Not changed

- A checkbox whose source line cannot be found that way (for example `- - [ ] x`) is still refused, with the existing message.

## Tests

- `test_taskToggle.ts`: clicks on rendered documents, including the cases above, and generated documents where every accepted click must change only the clicked checkbox.
- `test_taskList.ts`: each kind of space. `test_helpers.ts`: the wiki path on a really rendered body.
