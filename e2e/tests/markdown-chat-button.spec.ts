// E2E for the presentDocument "Chat" button (#3796): it puts the edits made
// since the agent last saw the document into the composer as a diff, unsent.

import { test, expect, type Page } from "@playwright/test";
import { ONE_SECOND_MS } from "../../packages/mulmoclaude/server/utils/time.ts";
import { PRESENT_DOCUMENT_PATH, mockPresentDocument, openSession, openSourceEditor, sourceEditor, switchToOtherSession } from "../fixtures/present-document";

const DOC_CONTENT = ["# Bookmarked document", "", "First paragraph.", ""].join("\n");
// Long enough to type while Chat's save is still in flight.
const SLOW_SAVE_MS = 1.5 * ONE_SECOND_MS;
const TASK_DOC = ["# Bookmarked document", "", "- [ ] Buy milk", ""].join("\n");

/** Let a reply that just arrived run its continuation and reach the DOM. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

const chatButton = (page: Page) => page.getByTestId("markdown-chat");
const composer = (page: Page) => page.getByTestId("user-input");

async function typeAtEnd(page: Page, text: string): Promise<void> {
  await sourceEditor(page).locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text);
}

/** Count agent runs, so a test can prove the draft was not sent. */
function countAgentRuns(page: Page): () => number {
  let runs = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/agent") runs += 1;
  });
  return () => runs;
}

test.describe("presentDocument — Chat button", () => {
  test("is disabled until something changed", async ({ page }) => {
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSession(page);
    await expect(chatButton(page)).toBeDisabled();
  });

  test("drafts the diff into the composer without sending it", async ({ page }) => {
    const agentRuns = countAgentRuns(page);
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);
    await typeAtEnd(page, "Added line");

    await chatButton(page).click();

    await expect(composer(page)).toHaveValue(/```diff/);
    await expect(composer(page)).toHaveValue(/\+Added line/);
    expect(await composer(page).inputValue()).toContain(PRESENT_DOCUMENT_PATH);
    await expect(composer(page)).toBeFocused();
    expect(agentRuns()).toBe(0);
  });

  test("still works on an inline document after it was saved empty", async ({ page }) => {
    // A saved-empty inline document holds `markdown: ""`, which used to read as
    // "no document" and refuse every later save — Chat's included.
    await mockPresentDocument(page, { content: DOC_CONTENT, inline: true });
    await openSourceEditor(page);
    await sourceEditor(page).locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("ControlOrMeta+s");
    await expect(page.getByTestId("markdown-unsaved")).toHaveCount(0);
    await page.keyboard.type("Fresh start");

    await chatButton(page).click();

    await expect(composer(page)).toHaveValue(/\+Fresh start/);
    await expect(page.getByTestId("markdown-unsaved")).toHaveCount(0);
  });

  test("saves unsaved edits before drafting", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);
    await typeAtEnd(page, "Unsaved line");

    await chatButton(page).click();

    await expect.poll(() => host.saves.length).toBe(1);
    expect(host.saves[0]).toContain("Unsaved line");
    await expect(page.getByTestId("markdown-unsaved")).toHaveCount(0);
  });

  test("text typed while Chat is saving is drafted next time, not lost", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT, saveDelayMs: SLOW_SAVE_MS });
    await openSourceEditor(page);
    await typeAtEnd(page, "Before the press\n");

    await chatButton(page).click();
    await expect.poll(() => host.saves.length).toBe(1);
    await typeAtEnd(page, "During the save");

    // The draft describes exactly what was saved.
    await expect(composer(page)).toHaveValue(/^\+Before the press$/m);
    expect(await composer(page).inputValue()).not.toContain("During the save");
    expect(host.saves[0]).not.toContain("During the save");
    await composer(page).fill("");

    await chatButton(page).click();

    await expect(composer(page)).toHaveValue(/^\+During the save/m);
    await expect(composer(page)).not.toHaveValue(/^[+-]Before the press/m);
  });

  test("edits saved along the way all reach the agent", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);
    await typeAtEnd(page, "first");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => host.saves.length).toBe(1);
    await page.keyboard.type(" second");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => host.saves.length).toBe(2);

    await chatButton(page).click();

    // Measured from the presented text, not from the first save.
    await expect(composer(page)).toHaveValue(/^\+first second/m);
    await expect(composer(page)).not.toHaveValue(/^-first/m);
  });

  test("a second press sends only what changed since the first", async ({ page }) => {
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);
    // Ends with a newline, so the second round is a pure addition after it.
    await typeAtEnd(page, "Round one\n");
    await chatButton(page).click();
    await expect(composer(page)).toHaveValue(/\+Round one/);
    await expect(chatButton(page)).toBeDisabled();
    await composer(page).fill("");

    await typeAtEnd(page, "Round two");
    await chatButton(page).click();

    await expect(composer(page)).toHaveValue(/\+Round two/);
    await expect(composer(page)).not.toHaveValue(/^[+-]Round one/m);
  });

  test("keeps what the user had already typed in the composer", async ({ page }) => {
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);
    await composer(page).fill("Carry on in the same way.");
    await typeAtEnd(page, "Added line");

    await chatButton(page).click();

    await expect(composer(page)).toHaveValue(/^Carry on in the same way\.\n\n/);
    await expect(composer(page)).toHaveValue(/\+Added line/);
  });

  test("remembers what the agent saw across a page reload", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);
    await typeAtEnd(page, "Saved before reload");
    await page.keyboard.press("ControlOrMeta+s");
    await expect.poll(() => host.saves.length).toBe(1);

    // After the reload the card loads the saved text. Had it taken that as what
    // the agent saw, the earlier edit would show as a removed line, not an added one.
    await page.reload();
    await openSourceEditor(page);
    await typeAtEnd(page, "After reload");
    await chatButton(page).click();

    await expect(composer(page)).toHaveValue(/^\+Saved before reloadAfter reload/m);
    await expect(composer(page)).not.toHaveValue(/^-Saved before reload/m);
  });

  test("waits for a task checkbox's write before drafting", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: TASK_DOC, saveDelayMs: SLOW_SAVE_MS });
    await openSession(page);
    await page.locator(".markdown-content input.md-task").first().click();

    await chatButton(page).click();
    await expect.poll(() => host.saves.length).toBe(1);

    // Read the composer first: if the write had not landed by then, nothing may be drafted yet.
    const draftedEarly = await composer(page).inputValue();
    if (host.savesAnswered === 0) expect(draftedEarly).toBe("");
    await expect(composer(page)).toHaveValue(/^\+- \[x\] Buy milk$/m);
    expect(host.savesAnswered).toBe(1);
  });

  test("drops the draft when the user switches session while Chat is saving", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT, saveDelayMs: SLOW_SAVE_MS });
    await openSourceEditor(page);
    await typeAtEnd(page, "Unsaved line");

    await chatButton(page).click();
    await expect.poll(() => host.saves.length).toBe(1);
    await switchToOtherSession(page);
    await expect.poll(() => host.savesAnswered).toBe(1);
    await settle(page);

    await expect(composer(page)).toHaveValue("");
  });
});
