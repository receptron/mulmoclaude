// A form open in the record modal stays the same form when an operation started
// before it (a feed's refresh, a calendar push, a record's deletion) ends and the
// collection is read again (#3916). The reload waits for the form to close.

import { test, expect, type Locator, type Page, type Route } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

const SLUG = "news";
const FIRST_RECORD = { id: "first", title: "First story" };
const LATE_RECORD = { id: "late", title: "Late story" };

const schema = {
  title: "News",
  icon: "rss_feed",
  dataPath: "data/feeds/news",
  primaryKey: "id",
  fields: {
    id: { type: "string", label: "ID", primary: true, required: true },
    title: { type: "string", label: "Title" },
  },
};

const FEED = { slug: SLUG, title: "News", icon: "rss_feed", source: "feed", schema: { ...schema, ingest: { kind: "rss", url: "https://example.com/rss" } } };
const CALENDAR = {
  slug: SLUG,
  title: "News",
  icon: "event",
  source: "user",
  schema: { ...schema, googleCalendar: { calendarId: "primary", map: { title: "summary" } } },
};

interface StoredCollection {
  collection: unknown;
  items: (typeof FIRST_RECORD)[];
  reads: number;
}

async function mockCollection(page: Page, stored: StoredCollection): Promise<void> {
  await page.route(
    (url) => url.pathname === `/api/collections/${SLUG}`,
    (route) => {
      stored.reads += 1;
      return route.fulfill({ json: { collection: stored.collection, items: stored.items } });
    },
  );
}

/** Holds the answer to one route until `release`, so a form can be opened and
 *  typed in while the request is under way. */
async function holdRoute(page: Page, pathname: string, answer: () => Record<string, unknown>): Promise<{ asked: Promise<void>; release: () => Promise<void> }> {
  let hold: (route: Route) => void = () => {};
  const held = new Promise<Route>((resolve) => {
    hold = resolve;
  });
  await page.route(
    (url) => url.pathname === pathname,
    (route) => hold(route),
  );
  return {
    asked: held.then(() => undefined),
    release: async () => (await held).fulfill({ json: answer() }),
  };
}

/** Types into the title field and returns a check that this very element is
 *  still in the page, holding the keyboard. */
async function typeTitle(page: Page, text: string): Promise<() => Promise<void>> {
  const field: Locator = page.getByTestId("collections-input-title");
  await field.fill(text);
  const element = await field.elementHandle();
  return async () => {
    expect(await element?.evaluate((node) => node.isConnected && document.activeElement === node)).toBe(true);
    await page.keyboard.type("!");
    await expect(field).toHaveValue(`${text}!`);
  };
}

test.describe("a collection form open while its collection is reloaded", () => {
  test.beforeEach(async ({ page }) => {
    await mockAllApis(page);
  });

  test("stays through a feed's first refresh, and the new records show once it closes", async ({ page }) => {
    const stored: StoredCollection = { collection: FEED, items: [], reads: 0 };
    await mockCollection(page, stored);
    const refresh = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => {
      stored.items = [LATE_RECORD];
      return { refreshed: true, written: 1, removed: 0, errors: [] };
    });
    await page.goto(`/feeds/${SLUG}`);
    await refresh.asked;
    await page.getByTestId("collections-add-item").click();
    const expectSameField = await typeTitle(page, "My own");

    await refresh.release();
    await expect(page.getByTestId("collections-refresh-feed")).toBeEnabled();
    await expectSameField();
    expect(stored.reads).toBe(1);

    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByText(LATE_RECORD.title)).toBeVisible();
    expect(stored.reads).toBe(2);
  });

  test("stays through a calendar push, which still says what it did", async ({ page }) => {
    const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => {
      stored.items = [FIRST_RECORD, LATE_RECORD];
      return { pushed: true, created: 1, updated: 0, conflicts: 0, localDeletes: 0, skipped: [], errors: [] };
    });
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await page.getByTestId("collections-add-item").click();
    const expectSameField = await typeTitle(page, "My own");

    await push.release();
    await expect(page.getByTestId("collections-refresh-note")).toBeVisible();
    await expectSameField();

    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByText(LATE_RECORD.title)).toBeVisible();
  });

  test("stays when a record's deletion ends after another form was opened", async ({ page }) => {
    const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD, LATE_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const deletion = await holdRoute(page, `/api/collections/${SLUG}/items/${FIRST_RECORD.id}`, () => {
      stored.items = [LATE_RECORD];
      return { deleted: true, itemId: FIRST_RECORD.id };
    });
    await page.goto(`/collections/${SLUG}`);
    await page.getByText(FIRST_RECORD.title).click();
    await page.getByTestId("collections-detail-remove").click();
    await page.getByTestId("host-confirm-ok").click();
    await deletion.asked;
    await page.getByTestId("collections-detail-close").click();
    await page.getByTestId("collections-add-item").click();
    const expectSameField = await typeTitle(page, "My own");

    const answered = page.waitForResponse((response) => response.request().method() === "DELETE");
    await deletion.release();
    await answered;
    await expectSameField();

    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByText(FIRST_RECORD.title)).toHaveCount(0);
    await expect(page.getByText(LATE_RECORD.title)).toBeVisible();
  });

  test("a refresh with no form open reloads at once", async ({ page }) => {
    const stored: StoredCollection = { collection: FEED, items: [FIRST_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const refresh = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => {
      stored.items = [FIRST_RECORD, LATE_RECORD];
      return { refreshed: true, written: 1, removed: 0, errors: [] };
    });
    await page.goto(`/feeds/${SLUG}`);
    await page.getByTestId("collections-refresh-feed").click();
    await refresh.asked;
    await refresh.release();
    await expect(page.getByText(LATE_RECORD.title)).toBeVisible();
  });

  test("an earlier error is gone once a held reload is done", async ({ page }) => {
    const stored: StoredCollection = { collection: FEED, items: [FIRST_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const refreshPath = `/api/collections/${SLUG}/refresh`;
    await page.route(
      (url) => url.pathname === refreshPath,
      (route) => route.fulfill({ status: 500, json: { error: "feed is down" } }),
    );
    await page.goto(`/feeds/${SLUG}`);
    await page.getByTestId("collections-refresh-feed").click();
    await expect(page.getByText(/feed is down/)).toBeVisible();

    const refresh = await holdRoute(page, refreshPath, () => ({ refreshed: true, written: 0, removed: 0, errors: [] }));
    await page.getByTestId("collections-refresh-feed").click();
    await refresh.asked;
    await page.getByTestId("collections-add-item").click();
    await refresh.release();
    await expect(page.getByTestId("collections-refresh-feed")).toBeEnabled();
    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByText(FIRST_RECORD.title)).toBeVisible();
    await expect(page.getByText(/feed is down/)).toHaveCount(0);
  });
});
