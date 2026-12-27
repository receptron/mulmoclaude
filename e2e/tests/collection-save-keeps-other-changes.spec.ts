// Saving a collection record sends only what was changed in the page, so what an
// agent or another tab changed in it meanwhile stays, and a record deleted
// meanwhile does not come back (#3932).

import { test, expect, type Page } from "@playwright/test";
import { applyRecordPatch, parseRecordPatch, type CollectionItem } from "@mulmoclaude/core/collection";
import { mockAllApis } from "../fixtures/api";
import { mockPubSubPublisher } from "../fixtures/pubsub";

const SLUG = "notes";
const RECORD = { id: "first", title: "Buy milk", status: "open", memo: "old memo", source: "imported" };
const COLLECTION = {
  slug: SLUG,
  title: "Notes",
  icon: "note",
  source: "project",
  schema: {
    title: "Notes",
    icon: "note",
    dataPath: "data/notes/items",
    primaryKey: "id",
    fields: {
      id: { type: "string", label: "ID", primary: true, required: true },
      title: { type: "string", label: "Title" },
      status: { type: "enum", label: "Status", values: ["open", "done"] },
      memo: { type: "string", label: "Memo" },
    },
  },
};

interface Stored {
  record: CollectionItem | null;
}

/** One stored record behind the real wire format of the item route. */
async function mockNotes(page: Page): Promise<Stored> {
  const stored: Stored = { record: { ...RECORD } };
  await page.route(
    (url) => url.pathname === `/api/collections/${SLUG}`,
    (route) => route.fulfill({ json: { collection: COLLECTION, items: stored.record ? [stored.record] : [] } }),
  );
  await page.route(
    (url) => url.pathname === `/api/collections/${SLUG}/items/${RECORD.id}`,
    (route) => {
      const patch = route.request().method() === "PATCH" ? parseRecordPatch(route.request().postDataJSON()) : null;
      if (!patch) return route.fulfill({ status: 400, json: { error: "expected a patch" } });
      if (!stored.record) return route.fulfill({ status: 410, json: { error: "item 'first' no longer exists" } });
      stored.record = applyRecordPatch(stored.record, patch);
      return route.fulfill({ json: { itemId: RECORD.id, item: stored.record } });
    },
  );
  return stored;
}

async function openForm(page: Page): Promise<void> {
  await page.goto(`/collections/${SLUG}`);
  await page.getByTestId(`collections-row-${RECORD.id}`).click();
  await page.getByTestId("collections-detail-edit").click();
}

test.describe("saving a record that was changed elsewhere meanwhile", () => {
  test.beforeEach(async ({ page }) => {
    await mockAllApis(page);
  });

  for (const isHeard of [true, false]) {
    test(`keeps the other change, ${isHeard ? "" : "not "}announced to the page`, async ({ page }) => {
      const updates = await mockPubSubPublisher(page);
      const stored = await mockNotes(page);
      await openForm(page);
      await page.getByTestId("collections-input-title").fill("Buy oat milk");
      stored.record = { ...RECORD, status: "done", memo: "new memo" };
      if (isHeard) await updates.publish(`collection:${SLUG}`, { slug: SLUG, ids: [RECORD.id], op: "upsert" });

      await page.getByTestId("collections-editor-save").click();
      await expect(page.getByTestId("collections-detail")).toContainText("new memo");
      expect(stored.record).toEqual({ ...RECORD, title: "Buy oat milk", status: "done", memo: "new memo" });
    });
  }

  test("does not bring a deleted record back, and keeps what was typed", async ({ page }) => {
    const stored = await mockNotes(page);
    await openForm(page);
    await page.getByTestId("collections-input-title").fill("Buy oat milk");
    stored.record = null;

    await page.getByTestId("collections-editor-save").click();
    await expect(page.getByRole("alert").filter({ hasText: "This record no longer exists." })).toBeInViewport();
    await expect(page.getByTestId("collections-input-title")).toHaveValue("Buy oat milk");
    expect(stored.record).toBeNull();
  });

  test("shows any other refusal as the server words it", async ({ page }) => {
    await mockNotes(page);
    await page.route(
      (url) => url.pathname === `/api/collections/${SLUG}/items/${RECORD.id}`,
      (route) => route.fulfill({ status: 404, json: { error: "collection 'notes' not found" } }),
    );
    await openForm(page);
    await page.getByTestId("collections-input-title").fill("Buy oat milk");
    await page.getByTestId("collections-editor-save").click();
    await expect(page.getByRole("alert").filter({ hasText: "collection 'notes' not found" })).toBeInViewport();
  });

  test("removes a field that was cleared in the form", async ({ page }) => {
    const stored = await mockNotes(page);
    await openForm(page);
    await page.getByTestId("collections-input-memo").fill("");
    await page.getByTestId("collections-editor-save").click();
    await expect(page.getByTestId("collections-detail")).toBeVisible();
    const { memo: __cleared, ...rest } = RECORD;
    expect(stored.record).toEqual(rest);
  });

  test("a choice made in the table changes that field alone", async ({ page }) => {
    const stored = await mockNotes(page);
    await page.goto(`/collections/${SLUG}`);
    const status = page.getByTestId(`collections-inline-enum-status-${RECORD.id}`);
    await expect(status).toHaveValue("open");
    stored.record = { ...RECORD, memo: "new memo" };
    await status.selectOption("done");
    await expect.poll(() => stored.record).toEqual({ ...RECORD, status: "done", memo: "new memo" });

    stored.record = null;
    await expect(status).toBeEnabled();
    await status.selectOption("open");
    await expect(page.getByTestId("collections-inline-error")).toContainText("This record no longer exists.");
    await expect(status).toHaveValue("done");
  });

  test("says so when the row went away before the table's save failed", async ({ page }) => {
    const updates = await mockPubSubPublisher(page);
    const stored = await mockNotes(page);
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route(
      (url) => url.pathname === `/api/collections/${SLUG}/items/${RECORD.id}`,
      async (route) => {
        await answered;
        await route.fulfill({ status: 410, json: { error: "item 'first' no longer exists" } });
      },
    );
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId(`collections-inline-enum-status-${RECORD.id}`).selectOption("done");
    stored.record = null;
    await updates.publish(`collection:${SLUG}`, { slug: SLUG, ids: [RECORD.id], op: "delete" });
    await expect(page.getByTestId(`collections-row-${RECORD.id}`)).toHaveCount(0);
    answer();
    await expect(page.getByRole("alert").filter({ hasText: "This record no longer exists." })).toBeInViewport();
  });
});
