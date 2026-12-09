// E2E for telling presentDocument's own saves apart from other writers.
// The pub/sub socket has no replay buffer, so a save's change event can be lost;
// a lost event must not make the card take the next remote write for its own.

import { test, expect, type Page } from "@playwright/test";
import { ONE_SECOND_MS } from "../../packages/mulmoclaude/server/utils/time.ts";
import { mockFileChannel, mockPresentDocument, openSourceEditor, sourceEditor } from "../fixtures/present-document";

const DOC_CONTENT = ["# Bookmarked document", "", "First paragraph.", ""].join("\n");
const AGENT_TEXT = ["# Bookmarked document", "", "Rewritten by the agent.", ""].join("\n");
const OWN_SAVE_MTIME_MS = 1000;
const REMOTE_WRITE_MTIME_MS = 2000;
// Long enough for the remote event to be read before our save writes.
const SLOW_WRITE_MS = 1.5 * ONE_SECOND_MS;

const reloadButton = (page: Page) => page.getByTestId("present-document-reload");

async function saveAnEdit(page: Page): Promise<void> {
  await sourceEditor(page).locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("Typed here.");
  await page.keyboard.press("ControlOrMeta+s");
}

test.describe("presentDocument — own saves vs remote writes", () => {
  test("a save whose change event is lost does not hide the next remote write", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    const fileChannel = await mockFileChannel(page);
    await openSourceEditor(page);
    await saveAnEdit(page);
    await expect.poll(() => host.saves.length).toBe(1);

    host.served = AGENT_TEXT;
    await fileChannel.publish(REMOTE_WRITE_MTIME_MS);

    await expect(page.getByText("Rewritten by the agent.")).toBeVisible();
  });

  test("Reload from disk is enabled once a save has finished, event or not", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    await mockFileChannel(page);
    await openSourceEditor(page);
    await saveAnEdit(page);
    await expect.poll(() => host.saves.length).toBe(1);

    await expect(reloadButton(page)).toBeEnabled();
  });

  test("a remote write that its in-flight save then overwrites does not replace the saved text", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT, writeDelayMs: SLOW_WRITE_MS });
    const fileChannel = await mockFileChannel(page);
    await openSourceEditor(page);
    const saveSent = page.waitForRequest((request) => request.postData()?.includes('"saveDoc"') ?? false);
    await saveAnEdit(page);
    await saveSent;

    // The agent writes while our save is still on its way to disk, and its
    // event is read before our text lands.
    host.served = AGENT_TEXT;
    await fileChannel.publish(REMOTE_WRITE_MTIME_MS);
    await expect.poll(() => host.saves.length, { timeout: SLOW_WRITE_MS * 4 }).toBe(1);

    // Our save landed last, so the file is ours: the editor stays, with our text.
    await expect(reloadButton(page)).toBeEnabled();
    await expect(sourceEditor(page)).toBeVisible();
    await expect(sourceEditor(page)).toContainText("Typed here.");
    await expect(page.getByText("Rewritten by the agent.")).toHaveCount(0);
  });

  test("the event of its own save leaves the editor open", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    const fileChannel = await mockFileChannel(page);
    await openSourceEditor(page);
    await saveAnEdit(page);
    await expect.poll(() => host.saves.length).toBe(1);

    // The card reads the file to see whose write the event announces; once
    // that read is answered, a remote verdict would already have closed it.
    const classifyingRead = page.waitForRequest((request) => request.postData()?.includes('"loadDoc"') ?? false);
    await fileChannel.publish(OWN_SAVE_MTIME_MS);
    await classifyingRead;

    await expect(sourceEditor(page)).toBeVisible();
    await expect(sourceEditor(page)).toContainText("Typed here.");
  });
});
