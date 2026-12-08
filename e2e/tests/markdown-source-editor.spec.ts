// E2E for the presentDocument source editor (#3796): a code editor inside the
// card, with the usual editor keys, save-and-stay on ⌘S / Ctrl+S, and — in a
// pane too narrow to split — a switch between the editor and the rendered view.

import { test, expect, type Page } from "@playwright/test";
import { ONE_SECOND_MS } from "../../packages/mulmoclaude/server/utils/time.ts";
import { mockPresentDocument, openSourceEditor, sourceEditor } from "../fixtures/present-document";

const DOC_CONTENT = ["# Bookmarked document", "", "First paragraph.", ""].join("\n");
const ADDED_TEXT = "Typed in the editor";
// Long enough that the second ⌘S is pressed while the first write is in flight.
const SLOW_SAVE_MS = 1.5 * ONE_SECOND_MS;
const QUEUED_SAVES_TIMEOUT_MS = 10 * ONE_SECOND_MS;
// Real time the mocked host holds each write: long enough that the fake-clock
// steps below all happen while auto save A is still in flight.
const SLOWER_THAN_AUTO_SAVE_MS = 4 * ONE_SECOND_MS;
// Fake-clock step past the View's auto-save debounce.
const PAST_AUTO_SAVE_DEBOUNCE_MS = 2 * ONE_SECOND_MS;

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

  test("⌘S keeps the editor open on an inline document too", async ({ page }) => {
    // An inline save comes back as a new `data.markdown` from the parent, which
    // used to look like a different document and close the editor.
    const host = await mockPresentDocument(page, { content: DOC_CONTENT, inline: true });
    await openSourceEditor(page);

    await typeAtEnd(page, ADDED_TEXT);
    await page.keyboard.press("ControlOrMeta+s");

    await expect(unsavedDot(page)).toHaveCount(0);
    await expect(sourceEditor(page)).toBeVisible();
    expect(host.saves).toEqual([]);
  });

  test("a save pressed while another is in flight is queued, not dropped", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT, saveDelayMs: SLOW_SAVE_MS });
    await openSourceEditor(page);

    await typeAtEnd(page, "first");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => host.saves.length).toBe(1);
    await page.keyboard.type(" second");
    await page.keyboard.press("ControlOrMeta+s");

    await expect.poll(() => host.saves.length, { timeout: QUEUED_SAVES_TIMEOUT_MS }).toBe(2);
    expect(host.saves[1]).toContain("first second");
    await expect(unsavedDot(page)).toHaveCount(0);
  });

  test("an older auto save never lands after a later ⌘S", async ({ page }) => {
    // Auto save A is in flight, auto save B has finished its debounce and waits
    // behind it, then ⌘S saves C. B must not be written after C.
    // The debounces run on a fake clock, so each fires exactly when stepped.
    await page.clock.install();
    const host = await mockPresentDocument(page, { content: DOC_CONTENT, saveDelayMs: SLOWER_THAN_AUTO_SAVE_MS });
    await openSourceEditor(page);
    await page.getByLabel("Live preview").check();
    await page.getByLabel("Auto save").check();

    await typeAtEnd(page, "A");
    await page.clock.runFor(PAST_AUTO_SAVE_DEBOUNCE_MS);
    await expect.poll(() => host.saves.length).toBe(1);
    await page.keyboard.type("B");
    await page.clock.runFor(PAST_AUTO_SAVE_DEBOUNCE_MS);
    await page.keyboard.type("C");
    await page.keyboard.press("ControlOrMeta+s");

    await expect(unsavedDot(page)).toHaveCount(0, { timeout: 3 * QUEUED_SAVES_TIMEOUT_MS });
    expect(host.saves.at(-1)).toContain("ABC");
  });

  test("saving an emptied document keeps the editor open", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);

    await sourceEditor(page).locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("ControlOrMeta+s");

    await expect.poll(() => host.saves).toEqual([""]);
    await expect(sourceEditor(page)).toBeVisible();
    await page.keyboard.type("back again");
    await expect(sourceEditor(page)).toContainText("back again");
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

  test("a pane too narrow to split switches between editor and document", async ({ page }) => {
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
    // Side by side, editor on the left: both visible is also true of a stack.
    const editorBox = await sourceEditor(page).boundingBox();
    const documentBox = await renderedDocument(page).boundingBox();
    expect(editorBox).not.toBeNull();
    expect(documentBox).not.toBeNull();
    expect((editorBox?.x ?? 0) + (editorBox?.width ?? 0)).toBeLessThanOrEqual(documentBox?.x ?? 0);
  });
});
