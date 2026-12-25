# fix: a task checkbox click can edit the wrong line (#3920)

## Cause

`findTaskLines` counts tasks with a regular expression and `marked` renders them with its own rules. The callers only compared the two counts, so opposite disagreements in one document cancelled out and the clicked index pointed at another line. Sanitising and raw HTML checkboxes can also make the page differ from what `marked` parsed.

## Change

- New `toggleClickedTask` (`@mulmoclaude/markdown-utils/markdown/taskToggle`): it edits the source, renders the source before and after with the caller's own renderer, and returns the edit only if the clicked checkbox's mark is the only thing that changed on the page. The markdown plugin's view and the wiki both use it instead of their own copies of the count check.
- `toggleCandidates` (`taskList.ts`) lists the lines worth trying: counted from the top and from the bottom, with the markers `marked` renders (`x`, `X`, a tab, a form feed, any Unicode space, and text after the brackets) and with the original rule. Including the original rule keeps every click that worked before working.
- `findTaskLines` and `toggleTaskAt` behave as before, because other hosts pair them with their own `marked`.
- The wiki passes the page's own image base folder to the check: an image path can decide how the HTML around it parses.
- Both callers split the frontmatter again when they render the edited document, because an edit can turn the top of the body into frontmatter.
- The refusal message says that the checkbox could not be matched to a line, in all eight languages. The counts can be equal.

## Not changed

- A checkbox whose source line cannot be found that way (for example `- - [ ] x`) is still refused. In the document view the message shows only while the source editor is open, as before.
- A task between two task-shaped code examples is still refused, as before: neither end of the list leads to it.
- A page with a raw `<noscript>` element is now refused as a whole. The page and the document used for the check parse it differently, so a checkbox in one cannot be matched to the other. Some of these pages worked before.
- Clicking a checkbox while another wiki page is loading saves the old page's text under the new page's name. This happens on `main` too and is a separate defect, #3924.

## Tests

- `test_taskToggle.ts`: clicks on rendered documents, including the cases above, and generated documents where every accepted click must change only the clicked checkbox.
- `test_helpers.ts`: the wiki path on a really rendered body.
- `e2e/tests/task-checkbox.spec.ts`: a saved and a refused click in the document view and the wiki page.
