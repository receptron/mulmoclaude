// A click on a rendered task checkbox saves an edit of that task, or nothing.

import { test, expect, type Page } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";
import { mockPresentDocument, openSession, PRESENT_DOCUMENT_TITLE } from "../fixtures/present-document";

const HEADING = `# ${PRESENT_DOCUMENT_TITLE}\n\n`;
const REFUSED = "could not be matched to a line";

// Every kind of block an extension renders, so a check that is not repeatable refuses here.
const RICH = "```js\nconst a = 1;\n```\n\n```mermaid\ngraph TD; A-->B\n```\n\n$x^2$ and [a link](https://example.org) and ![](./a.png)\n\n$$\ny\n$$\n\n";
const TOGGLED = `${HEADING}${RICH}    - [ ] example\n\n- [\t] first\n- [ ] second\n`;
const TOGGLED_SAVED = TOGGLED.replace("- [\t] first", "- [x] first");
// One checkbox on the page and one line the source walker finds: not the same task.
const MISALIGNED = `${HEADING}    - [ ] example\n\ntext\n\n- - [ ] real\n`;

// Checking the task would make the block at the top valid frontmatter, and hide it.
const BECOMES_FRONTMATTER = `---\ntodos:\n  - [\t] # one\n---\n\n${HEADING}`;
const FRONTMATTER = `---\ntitle: Tasks\n---\n\n${HEADING}- [ ] first\n`;

/** Serves one wiki page and collects the content of every save. */
async function openWikiPage(page: Page, content: string): Promise<string[]> {
  const saves: string[] = [];
  await mockAllApis(page);
  await page.route(
    (url) => url.pathname === "/api/wiki",
    async (route) => {
      const request = route.request();
      const body = request.method() === "POST" ? request.postDataJSON() : {};
      if (body.action === "save") saves.push(body.content);
      await route.fulfill({ json: { data: { action: "page", title: "Tasks", pageName: "tasks", pageExists: true, content: body.content ?? content } } });
    },
  );
  await page.goto("/wiki/pages/tasks");
  return saves;
}

async function openDocument(page: Page, content: string): Promise<string[]> {
  const host = await mockPresentDocument(page, { content });
  await openSession(page);
  return host.saves;
}

// The document view shows the message only while its source editor is open.
const SURFACES = [
  { name: "document", open: openDocument, body: ".markdown-content", showsRefusal: false },
  { name: "wiki page", open: openWikiPage, body: '[data-testid="wiki-page-body"]', showsRefusal: true },
];

SURFACES.forEach(({ name, open, body, showsRefusal }) => {
  test(`${name}: saves the clicked task and leaves the code example alone`, async ({ page }) => {
    const saves = await open(page, TOGGLED);
    const checkbox = page.locator(`${body} input.md-task`).first();
    await checkbox.click();
    await expect.poll(() => saves).toEqual([TOGGLED_SAVED]);
    await expect(checkbox).toBeChecked();
  });

  test(`${name}: keeps the frontmatter when it saves`, async ({ page }) => {
    const saves = await open(page, FRONTMATTER);
    await page.locator(`${body} input.md-task`).click();
    await expect.poll(() => saves).toEqual([FRONTMATTER.replace("- [ ]", "- [x]")]);
  });

  test(`${name}: refuses a click that would hide the task`, async ({ page }) => {
    const saves = await open(page, BECOMES_FRONTMATTER);
    const checkbox = page.locator(`${body} input.md-task`);
    await checkbox.click();
    await expect(checkbox).toBeVisible();
    await expect(checkbox).not.toBeChecked();
    expect(saves).toEqual([]);
  });

  test(`${name}: refuses a click it cannot trace`, async ({ page }) => {
    const saves = await open(page, MISALIGNED);
    const checkbox = page.locator(`${body} input.md-task`);
    await checkbox.click();
    if (showsRefusal) await expect(page.getByText(REFUSED).first()).toBeVisible();
    await expect(checkbox).not.toBeChecked();
    expect(saves).toEqual([]);
  });
});
