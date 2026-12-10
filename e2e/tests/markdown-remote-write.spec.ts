// E2E for telling presentDocument's own saves apart from other writers.
// The pub/sub socket has no replay buffer, so a save's change event can be lost;
// a lost event must not make the card take the next remote write for its own.
//
// A misread write shows up as a refetch: a remote verdict closes the editor and
// loads the file again. A test cannot watch for a refetch that never comes, so
// it ends with a sentinel remote write: once that is on screen, every earlier
// verdict has acted, and the read count says whether one of them refetched.

import { test, expect, type Page } from "@playwright/test";
import { ONE_SECOND_MS } from "../../packages/mulmoclaude/server/utils/time.ts";
import {
  mockFileChannel,
  mockPresentDocument,
  openSourceEditor,
  sourceEditor,
  type FileChannelMock,
  type PresentDocumentMock,
} from "../fixtures/present-document";

const DOC_CONTENT = ["# Bookmarked document", "", "First paragraph.", ""].join("\n");
const AGENT_TEXT = ["# Bookmarked document", "", "Rewritten by the agent.", ""].join("\n");
const OWN_SAVE_MTIME_MS = ONE_SECOND_MS;
const REMOTE_WRITE_MTIME_MS = 2 * ONE_SECOND_MS;
const LATER_WRITE_MTIME_MS = 3 * ONE_SECOND_MS;
const SENTINEL_MTIME_MS = 4 * ONE_SECOND_MS;
const SENTINEL_TEXT = ["# Bookmarked document", "", "Sentinel write.", ""].join("\n");
// Long enough for the remote event to be read before our save writes.
const SLOW_WRITE_MS = 1.5 * ONE_SECOND_MS;
// Long enough for our save to land while the file is being read.
const SLOW_READ_MS = 2 * SLOW_WRITE_MS;
const SLOW_STEPS_TIMEOUT_MS = 4 * SLOW_READ_MS;

const reloadButton = (page: Page) => page.getByTestId("present-document-reload");

async function saveAnEdit(page: Page): Promise<void> {
  await sourceEditor(page).locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("Typed here.");
  await page.keyboard.press("ControlOrMeta+s");
}

/** Wait until the `reads` the test expects have arrived and been answered. */
async function waitForReads(host: PresentDocumentMock, before: number, reads: number): Promise<void> {
  await expect.poll(() => host.loads - before, { timeout: SLOW_STEPS_TIMEOUT_MS }).toBe(reads);
  await expect.poll(() => host.answered - before, { timeout: SLOW_STEPS_TIMEOUT_MS }).toBe(reads);
}

/** After `waitForReads`, a sentinel remote write costs one read and one
 *  refetch. A verdict that misread an earlier event refetched as well. */
async function expectNoRefetch(page: Page, host: PresentDocumentMock, fileChannel: FileChannelMock, before: number, reads: number): Promise<void> {
  host.failLoads = false;
  host.served = SENTINEL_TEXT;
  await fileChannel.publish(SENTINEL_MTIME_MS);
  await expect(page.getByText("Sentinel write.")).toBeVisible({ timeout: SLOW_STEPS_TIMEOUT_MS });
  expect(host.loads - before).toBe(reads + 2);
}

async function expectEditorKept(page: Page, text: string): Promise<void> {
  await expect(sourceEditor(page)).toBeVisible();
  await expect(sourceEditor(page)).toContainText(text);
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

  test("the event of its own save leaves the editor open", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    const fileChannel = await mockFileChannel(page);
    await openSourceEditor(page);
    await saveAnEdit(page);
    await expect.poll(() => host.saves.length).toBe(1);

    const before = host.loads;
    await fileChannel.publish(OWN_SAVE_MTIME_MS);

    await waitForReads(host, before, 1);
    await expectEditorKept(page, "Typed here.");
    await expectNoRefetch(page, host, fileChannel, before, 1);
  });

  test("an unreadable file after its own save keeps the unsaved draft", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    const fileChannel = await mockFileChannel(page);
    await openSourceEditor(page);
    await saveAnEdit(page);
    await expect.poll(() => host.saves.length).toBe(1);
    await page.keyboard.type(" Not saved yet.");

    host.failLoads = true;
    const before = host.loads;
    await fileChannel.publish(OWN_SAVE_MTIME_MS);

    await waitForReads(host, before, 1);
    await expectEditorKept(page, "Not saved yet.");
    await expectNoRefetch(page, host, fileChannel, before, 1);
  });

  test("a remote write that its in-flight save then overwrites does not replace the saved text", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT, writeDelayMs: SLOW_WRITE_MS });
    const fileChannel = await mockFileChannel(page);
    await openSourceEditor(page);
    const saveSent = page.waitForRequest((request) => request.postData()?.includes('"saveDoc"') ?? false);
    await saveAnEdit(page);
    await saveSent;

    // The agent writes while our save is still on its way to disk, and its
    // event is read before our text lands; the read after our save is ours.
    host.served = AGENT_TEXT;
    const before = host.loads;
    await fileChannel.publish(REMOTE_WRITE_MTIME_MS);

    await waitForReads(host, before, 2);
    await expectEditorKept(page, "Typed here.");
    await expectNoRefetch(page, host, fileChannel, before, 2);
    await expect(reloadButton(page)).toBeEnabled();
  });

  test("a read that our save lands in the middle of is read again", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT, writeDelayMs: SLOW_WRITE_MS });
    const fileChannel = await mockFileChannel(page);
    await openSourceEditor(page);
    const saveSent = page.waitForRequest((request) => request.postData()?.includes('"saveDoc"') ?? false);
    await saveAnEdit(page);
    await saveSent;

    // The read starts on the agent's text and is answered after our save has
    // landed and settled, so its text is already out of date.
    host.served = AGENT_TEXT;
    host.loadDelayMs = SLOW_READ_MS;
    const before = host.loads;
    await fileChannel.publish(REMOTE_WRITE_MTIME_MS);

    await waitForReads(host, before, 2);
    await expectEditorKept(page, "Typed here.");
    await expectNoRefetch(page, host, fileChannel, before, 2);
  });

  test("the agent writing back an earlier text of ours is shown", async ({ page }) => {
    const host = await mockPresentDocument(page, { content: DOC_CONTENT });
    const fileChannel = await mockFileChannel(page);
    await openSourceEditor(page);
    await saveAnEdit(page);
    await expect.poll(() => host.saves.length).toBe(1);
    const ourText = host.served;
    await fileChannel.publish(OWN_SAVE_MTIME_MS);

    host.served = AGENT_TEXT;
    await fileChannel.publish(REMOTE_WRITE_MTIME_MS);
    await expect(page.getByText("Rewritten by the agent.")).toBeVisible();

    host.served = ourText;
    await fileChannel.publish(LATER_WRITE_MTIME_MS);
    await expect(page.getByText("Typed here.")).toBeVisible();
  });
});
