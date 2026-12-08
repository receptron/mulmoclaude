// E2E for the presentDocument source editor (#3796): a code editor inside the
// card, with the usual editor keys, save-and-stay on ⌘S / Ctrl+S, and — in a
// pane taller than wide — a switch between the editor and the rendered view.

import { test, expect, type Page } from "@playwright/test";
import { mockPresentDocument, openSourceEditor, sourceEditor } from "../fixtures/present-document";

const DOC_CONTENT = ["# Bookmarked document", "", "First paragraph.", ""].join("\n");
const ADDED_TEXT = "Typed in the editor";

const unsavedDot = (page: Page) => page.getByTestId("markdown-unsaved");
const renderedDocument = (page: Page) => page.locator(".markdown-content-wrapper");

/** Put the caret at the end of the document and type there. */
async function typeAtEnd(page: Page, text: string): Promise<void> {
  await sourceEditor(page).locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text);
}

test.describe("presentDocument — source editor", () => {
  test("highlights markdown without CodeMirror reporting a crash", async ({ page }) => {
    // Two installed copies of `@lezer/common` leave the highlighter unable to
    // match node types: CodeMirror logs a crash and drops highlighting, but the
    // editor still types and saves, so nothing else here would notice.
    const errors: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);

    await expect(sourceEditor(page).locator(".cm-line").first().locator("span")).not.toHaveCount(0);
    expect(errors.filter((text) => text.includes("CodeMirror"))).toEqual([]);
  });

  test("⌘S / Ctrl+S saves the buffer and leaves the editor open", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);
    await expect(unsavedDot(page)).toHaveCount(0);

    await typeAtEnd(page, ADDED_TEXT);
    await expect(unsavedDot(page)).toBeVisible();

    await page.keyboard.press("ControlOrMeta+s");

    await expect.poll(() => host.saves.length).toBe(1);
    expect(host.saves[0]).toContain(ADDED_TEXT);
    await expect(unsavedDot(page)).toHaveCount(0);
    await expect(sourceEditor(page)).toBeVisible();
  });

  test("undo takes an edit back, and the document is clean again", async ({ page }) => {
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);

    await typeAtEnd(page, ADDED_TEXT);
    await expect(unsavedDot(page)).toBeVisible();
    await page.keyboard.press("ControlOrMeta+z");

    await expect(sourceEditor(page)).not.toContainText(ADDED_TEXT);
    await expect(unsavedDot(page)).toHaveCount(0);
  });

  test("⌘F / Ctrl+F opens the editor's search panel", async ({ page }) => {
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);

    await sourceEditor(page).locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+f");

    await expect(sourceEditor(page).locator(".cm-search")).toBeVisible();
  });

  test("a pane taller than wide switches between editor and document", async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 1000 });
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);

    // Opening the source shows only the editor.
    await expect(renderedDocument(page)).toBeHidden();
    await typeAtEnd(page, ADDED_TEXT);

    // The document side renders the unsaved buffer, so the edit is visible
    // before it is saved.
    await page.getByTestId("markdown-pane-toggle").click();
    await expect(sourceEditor(page)).toBeHidden();
    await expect(renderedDocument(page)).toContainText(ADDED_TEXT);

    await page.getByTestId("markdown-pane-toggle").click();
    await expect(sourceEditor(page)).toBeVisible();
    await expect(renderedDocument(page)).toBeHidden();
  });

  test("a wide pane keeps the editor and the document side by side", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);

    await expect(renderedDocument(page)).toBeVisible();
    await expect(page.getByTestId("markdown-pane-toggle")).toHaveCount(0);
  });
});
