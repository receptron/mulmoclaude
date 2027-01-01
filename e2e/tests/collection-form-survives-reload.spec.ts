// A form open in the record modal stays the same form when an operation started
// before it (a feed's refresh, a calendar push, a record's deletion) ends and the
// collection is read again (#3916). The reload waits for the form to close.

import { test, expect, type Locator, type Page, type Route } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";
import { FIXED_NOW, FIXED_TODAY, fixPageClock } from "../fixtures/clock";
import { ONE_HOUR_MS } from "../../packages/mulmoclaude/server/utils/time.ts";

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
    day: { type: "date", label: "Day" },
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

/** Has a field whose records are read from another collection, after its own. */
const LINKED = { ...CALENDAR, schema: { ...CALENDAR.schema, fields: { ...schema.fields, author: { type: "ref", to: "people", label: "Author" } } } };
const PUSHED = { pushed: true, created: 0, updated: 1, conflicts: 0, localDeletes: 0, skipped: [], errors: [] };

interface StoredCollection {
  collection: unknown;
  items: { id: string; title: string; day?: string }[];
  reads: number;
  readsFail?: boolean;
}

async function mockCollection(page: Page, stored: StoredCollection): Promise<void> {
  await page.route(
    (url) => url.pathname === `/api/collections/${SLUG}`,
    (route) => {
      stored.reads += 1;
      if (stored.readsFail) return route.fulfill({ status: 500, json: { error: "cannot read" } });
      return route.fulfill({ json: { collection: stored.collection, items: stored.items } });
    },
  );
}

/** Holds the answer to one route until `release`, so a form can be opened and
 *  typed in while the request is under way. */
async function holdRoute(
  page: Page,
  pathname: string,
  answer: () => Record<string, unknown>,
  status = 200,
): Promise<{ asked: Promise<void>; release: () => Promise<void> }> {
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
    release: async () => (await held).fulfill({ status, json: answer() }),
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

/** Until what has already arrived is drawn. */
async function nextPaint(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

async function holdLinkedRecords(page: Page): ReturnType<typeof holdRoute> {
  return holdRoute(page, "/api/collections/people", () => ({ collection: { ...CALENDAR, slug: "people" }, items: [{ id: "ann", title: "Ann" }] }));
}

/** Lets the linked records in and waits until they are drawn. */
async function releaseLinkedRecords(page: Page, people: Awaited<ReturnType<typeof holdRoute>>): Promise<void> {
  const answered = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/collections/people");
  await people.release();
  await (await answered).finished();
  await nextPaint(page);
}

/** Collects the reads of the collection from here on, for the test to answer. */
async function collectReads(page: Page): Promise<Route[]> {
  const reads: Route[] = [];
  await page.route(
    (url) => url.pathname === `/api/collections/${SLUG}`,
    (route) => {
      reads.push(route);
    },
  );
  return reads;
}

/** Changes the address inside the app, as the browser's back button does. */
async function moveTo(page: Page, address: string): Promise<void> {
  await page.evaluate((url) => {
    window.history.pushState(null, "", url);
    window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
  }, address);
}

async function openTodaysForm(page: Page): Promise<void> {
  const day = page.getByTestId(`collection-calendar-day-${FIXED_TODAY}`);
  await day.focus();
  await day.press("Enter");
  await page.getByTestId("collection-day-view-create").click();
}

test.beforeEach(({ page }) => fixPageClock(page));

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
    const search = page.getByRole("textbox", { name: /Search records/ });
    await search.fill("nothing like this");
    await expect(page.getByText(FIRST_RECORD.title)).toHaveCount(0);
    await page.getByTestId("collections-refresh-feed").click();
    await refresh.asked;
    await refresh.release();
    await expect(page.getByText(LATE_RECORD.title)).toBeVisible();
    await expect(search).toHaveValue("");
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

  test("stays when a refresh starts an agent, instead of leaving for its chat", async ({ page }) => {
    const agentFed = { ...CALENDAR, schema: { ...schema, ingest: { kind: "agent" } } };
    await mockCollection(page, { collection: agentFed, items: [FIRST_RECORD], reads: 0 });
    const refresh = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => ({
      refreshed: true,
      written: 0,
      errors: [],
      dispatched: true,
      chatId: "agent-chat",
    }));
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collections-refresh-feed").click();
    await refresh.asked;
    await page.getByTestId("collections-add-item").click();
    const expectSameField = await typeTitle(page, "My own");
    await refresh.release();
    await expect(page.getByTestId("collections-refresh-note")).toBeVisible();
    await expectSameField();
    expect(new URL(page.url()).pathname).toBe(`/collections/${SLUG}`);
  });

  test("a form in the calendar's day popup stays when the operation fails, and the error shows after it", async ({ page }) => {
    await mockCollection(page, { collection: CALENDAR, items: [{ ...FIRST_RECORD, day: FIXED_TODAY }], reads: 0 });
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => ({ error: "google is down" }), 500);
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await openTodaysForm(page);
    const expectSameField = await typeTitle(page, "My own");
    await push.release();
    await expect(page.getByTestId("collections-push-calendar")).toBeEnabled();
    await expectSameField();
    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByText(/google is down/)).toBeVisible();
  });

  test("a form opened during another one's save is left alone", async ({ page }) => {
    const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const save = await holdRoute(page, `/api/collections/${SLUG}/items`, () => {
      stored.items = [FIRST_RECORD, LATE_RECORD];
      return { itemId: LATE_RECORD.id, item: LATE_RECORD };
    });
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collections-add-item").click();
    await page.getByTestId("collections-input-title").fill(LATE_RECORD.title);
    await page.getByTestId("collections-editor-save").click();
    await save.asked;
    await page.getByTestId("collections-editor-cancel").click();
    await page.getByTestId("collections-add-item").click();
    const expectSameField = await typeTitle(page, "My own");
    const answered = page.waitForResponse((response) => response.request().method() === "POST" && response.url().endsWith("/items"));
    await save.release();
    await answered;
    await expectSameField();
    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByText(LATE_RECORD.title)).toBeVisible();
  });

  test("a held reload that fails says so", async ({ page }) => {
    const stored: StoredCollection = { collection: FEED, items: [FIRST_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const refresh = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => {
      stored.readsFail = true;
      return { refreshed: true, written: 1, removed: 0, errors: [] };
    });
    await page.goto(`/feeds/${SLUG}`);
    await page.getByTestId("collections-refresh-feed").click();
    await refresh.asked;
    await page.getByTestId("collections-add-item").click();
    await refresh.release();
    await expect(page.getByTestId("collections-refresh-feed")).toBeEnabled();
    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByText(/cannot read/)).toBeVisible();
  });

  test("a held reload opens the record the address asks for", async ({ page }) => {
    const stored: StoredCollection = { collection: FEED, items: [], reads: 0 };
    await mockCollection(page, stored);
    const refresh = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => {
      stored.items = [LATE_RECORD];
      return { refreshed: true, written: 1, removed: 0, errors: [] };
    });
    await page.goto(`/feeds/${SLUG}?selected=${LATE_RECORD.id}`);
    await refresh.asked;
    await page.getByTestId("collections-add-item").click();
    await refresh.release();
    await expect(page.getByTestId("collections-refresh-feed")).toBeEnabled();
    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByTestId("collections-detail-title")).toHaveText(LATE_RECORD.id);
    expect(stored.reads).toBe(2);
  });

  test("a save with a reload held reads the collection once", async ({ page }) => {
    const stored: StoredCollection = { collection: FEED, items: [FIRST_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const refresh = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => ({ refreshed: true, written: 0, removed: 0, errors: [] }));
    await page.route(
      (url) => url.pathname === `/api/collections/${SLUG}/items`,
      (route) => {
        stored.items = [FIRST_RECORD, LATE_RECORD];
        return route.fulfill({ json: { itemId: LATE_RECORD.id, item: LATE_RECORD } });
      },
    );
    await page.goto(`/feeds/${SLUG}`);
    await page.getByTestId("collections-refresh-feed").click();
    await refresh.asked;
    await page.getByTestId("collections-add-item").click();
    await refresh.release();
    await expect(page.getByTestId("collections-refresh-feed")).toBeEnabled();
    await page.getByTestId("collections-editor-save").click();
    await expect(page.getByTestId("collections-detail-title")).toHaveText(LATE_RECORD.id);
    expect(stored.reads).toBe(2);
  });

  test("an operation's error still shows when the form is saved", async ({ page }) => {
    await mockCollection(page, { collection: CALENDAR, items: [FIRST_RECORD], reads: 0 });
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => ({ error: "google is down" }), 500);
    await page.route(
      (url) => url.pathname === `/api/collections/${SLUG}/items`,
      (route) => route.fulfill({ json: { itemId: FIRST_RECORD.id, item: FIRST_RECORD } }),
    );
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await page.getByTestId("collections-add-item").click();
    await push.release();
    await expect(page.getByTestId("collections-push-calendar")).toBeEnabled();
    await page.getByTestId("collections-editor-save").click();
    await expect(page.getByTestId("collections-detail-title")).toHaveText(FIRST_RECORD.id);
    await expect(page.getByText(/google is down/)).toBeVisible();
  });

  test("a second form from the day popup can be saved while the first one's save is under way", async ({ page }) => {
    await mockCollection(page, { collection: CALENDAR, items: [{ ...FIRST_RECORD, day: FIXED_TODAY }], reads: 0 });
    const save = await holdRoute(page, `/api/collections/${SLUG}/items`, () => ({ itemId: LATE_RECORD.id, item: LATE_RECORD }));
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await openTodaysForm(page);
    await page.getByTestId("collections-editor-save").click();
    await save.asked;
    await expect(page.getByTestId("collections-editor-save")).toBeDisabled();
    await page.getByTestId("collection-day-view-create").click();
    await expect(page.getByTestId("collections-editor-save")).toBeEnabled();
    await save.release();
  });

  test("cancelling the edit of a record deleted meanwhile does not bring it back", async ({ page }) => {
    const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD, LATE_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const deletion = await holdRoute(page, `/api/collections/${SLUG}/items/${FIRST_RECORD.id}`, () => {
      stored.readsFail = true;
      return { deleted: true, itemId: FIRST_RECORD.id };
    });
    await page.goto(`/collections/${SLUG}`);
    await page.getByText(FIRST_RECORD.title).click();
    await page.getByTestId("collections-detail-remove").click();
    await page.getByTestId("host-confirm-ok").click();
    await deletion.asked;
    await page.getByTestId("collections-detail-edit").click();
    const expectSameField = await typeTitle(page, "Edited");
    const answered = page.waitForResponse((response) => response.request().method() === "DELETE");
    await deletion.release();
    await answered;
    await expectSameField();
    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByText(/cannot read/)).toBeVisible();
    await expect(page.getByTestId("collections-record-modal")).toHaveCount(0);
  });

  test("the record and the day an edit was started from are open again after a held reload", async ({ page }) => {
    const stored: StoredCollection = { collection: CALENDAR, items: [{ ...FIRST_RECORD, day: FIXED_TODAY }], reads: 0 };
    await mockCollection(page, stored);
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => {
      stored.items = [{ ...FIRST_RECORD, title: "Pushed story", day: FIXED_TODAY }];
      return { pushed: true, created: 1, updated: 0, conflicts: 0, localDeletes: 0, skipped: [], errors: [] };
    });
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await page.getByTestId(`collection-calendar-chip-${FIRST_RECORD.id}`).click();
    await page.getByTestId("collections-detail-edit").click();
    await push.release();
    await expect(page.getByTestId("collections-refresh-note")).toBeVisible();
    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByTestId("collection-day-view-detail")).toBeVisible();
    await expect(page.getByTestId("collections-detail-value-title")).toHaveText("Pushed story");
    expect(stored.reads).toBe(2);
  });

  test("a form opened while linked records are still being read stays where it is", async ({ page }) => {
    const stored: StoredCollection = { collection: LINKED, items: [{ ...FIRST_RECORD, day: FIXED_TODAY }, LATE_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => PUSHED);
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await page.getByTestId(`collection-calendar-chip-${FIRST_RECORD.id}`).click();
    await page.getByTestId("collections-detail-edit").click();
    await push.release();
    await expect(page.getByTestId("collections-refresh-note")).toBeVisible();

    const people = await holdLinkedRecords(page);
    await page.getByTestId("collections-editor-cancel").click();
    await people.asked;
    await page.getByTestId(`collection-calendar-undated-${LATE_RECORD.id}`).click();
    await page.getByTestId("collections-detail-edit").click();
    const expectSameField = await typeTitle(page, "Edited");
    await releaseLinkedRecords(page, people);
    await expectSameField();
    await expect(page.getByTestId("collections-record-modal")).toBeVisible();
  });

  for (const closes of [false, true]) {
    test(`a record opened${closes ? " and closed" : ""} while linked records are still being read stays ${closes ? "closed" : "open"}`, async ({ page }) => {
      const stored: StoredCollection = { collection: LINKED, items: [FIRST_RECORD, LATE_RECORD], reads: 0 };
      await mockCollection(page, stored);
      const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => PUSHED);
      await page.goto(`/collections/${SLUG}`);
      await page.getByTestId("collections-push-calendar").click();
      await push.asked;
      await page.getByText(FIRST_RECORD.title).click();
      await page.getByTestId("collections-detail-edit").click();
      await push.release();
      await expect(page.getByTestId("collections-refresh-note")).toBeVisible();

      const people = await holdLinkedRecords(page);
      await page.getByTestId("collections-editor-cancel").click();
      await people.asked;
      await page.getByText(LATE_RECORD.title).click();
      if (closes) await page.getByTestId("collections-detail-close").click();
      await releaseLinkedRecords(page, people);
      if (closes) await expect(page.getByTestId("collections-record-modal")).toHaveCount(0);
      else await expect(page.getByTestId("collections-detail-title")).toHaveText(LATE_RECORD.id);
    });
  }

  test("a form in the day popup stays when another operation's reload fails", async ({ page }) => {
    const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => PUSHED);
    const sync = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => ({ refreshed: true, written: 0, removed: 0, errors: [] }));
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await page.getByTestId("collections-push-calendar").click();
    await page.getByTestId("collections-refresh-feed").click();
    await Promise.all([push.asked, sync.asked]);
    await openTodaysForm(page);
    await push.release();
    await expect(page.getByTestId("collections-refresh-note")).toBeVisible();

    const reads = await collectReads(page);
    await page.getByTestId("collections-editor-cancel").click();
    await expect.poll(() => reads.length).toBe(1);
    await sync.release();
    await expect.poll(() => reads.length).toBe(2);
    await reads[0]?.fulfill({ json: { collection: stored.collection, items: stored.items } });
    await openTodaysForm(page);
    const expectSameField = await typeTitle(page, "My own");
    const failed = page.waitForResponse((response) => response.status() === 500);
    await reads[1]?.fulfill({ status: 500, json: { error: "cannot read" } });
    await (await failed).finished();
    await nextPaint(page);
    await expectSameField();
    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByText(/cannot read/)).toBeVisible();
  });

  test("a record opened after a save, while linked records are still being read, stays open", async ({ page }) => {
    await mockCollection(page, { collection: LINKED, items: [FIRST_RECORD, LATE_RECORD], reads: 0 });
    await page.route(
      (url) => url.pathname === `/api/collections/${SLUG}/items/${FIRST_RECORD.id}`,
      (route) => route.fulfill({ json: { itemId: FIRST_RECORD.id, item: FIRST_RECORD } }),
    );
    await page.goto(`/collections/${SLUG}`);
    await page.getByText(FIRST_RECORD.title).click();
    await page.getByTestId("collections-detail-edit").click();
    const people = await holdLinkedRecords(page);
    await page.getByTestId("collections-editor-save").click();
    await people.asked;
    await page.getByText(LATE_RECORD.title).click();
    await releaseLinkedRecords(page, people);
    await expect(page.getByTestId("collections-detail-title")).toHaveText(LATE_RECORD.id);
  });

  for (const next of [LATE_RECORD.id, null]) {
    test(`a held reload follows an address that asks for ${next ? "another record" : "no record"} meanwhile`, async ({ page }) => {
      const stored: StoredCollection = { collection: LINKED, items: [FIRST_RECORD, LATE_RECORD], reads: 0 };
      await mockCollection(page, stored);
      const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => PUSHED);
      await page.goto(`/collections/${SLUG}?selected=${FIRST_RECORD.id}`);
      await expect(page.getByTestId("collections-detail-title")).toHaveText(FIRST_RECORD.id);
      await page.getByTestId("collections-detail-close").click();
      await page.getByTestId("collections-push-calendar").click();
      await push.asked;
      await moveTo(page, `/collections/${SLUG}?selected=${FIRST_RECORD.id}`);
      await page.getByTestId("collections-detail-edit").click();
      await push.release();
      await expect(page.getByTestId("collections-refresh-note")).toBeVisible();

      const reads = await collectReads(page);
      const people = await holdLinkedRecords(page);
      await page.getByTestId("collections-editor-cancel").click();
      await expect.poll(() => reads.length).toBe(1);
      const move = () => moveTo(page, next ? `/collections/${SLUG}?selected=${next}` : `/collections/${SLUG}`);
      if (next) await move();
      await reads[0]?.fulfill({ json: { collection: stored.collection, items: stored.items } });
      await people.asked;
      if (!next) await move();
      await releaseLinkedRecords(page, people);
      if (next) await expect(page.getByTestId("collections-detail-title")).toHaveText(next);
      else await expect(page.getByTestId("collections-record-modal")).toHaveCount(0);
    });
  }
});

test.describe("a collection view whose saves, reloads and failures overlap", () => {
  test.beforeEach(async ({ page }) => {
    await mockAllApis(page);
  });

  test("a form in the day popup stays when an earlier reload is answered after a later one", async ({ page }) => {
    const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => PUSHED);
    const sync = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => ({ refreshed: true, written: 0, removed: 0, errors: [] }));
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collections-push-calendar").click();
    await page.getByTestId("collections-refresh-feed").click();
    await Promise.all([push.asked, sync.asked]);
    await page.getByTestId("collections-add-item").click();
    await push.release();
    await expect(page.getByTestId("collections-refresh-note")).toBeVisible();

    const reads = await collectReads(page);
    await page.getByTestId("collections-editor-cancel").click();
    await expect.poll(() => reads.length).toBe(1);
    await sync.release();
    await expect.poll(() => reads.length).toBe(2);
    const answer = { json: { collection: stored.collection, items: stored.items } };
    await reads[1]?.fulfill(answer);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await openTodaysForm(page);
    const expectSameField = await typeTitle(page, "My own");
    const answered = page.waitForResponse((response) => new URL(response.url()).pathname === `/api/collections/${SLUG}`);
    await reads[0]?.fulfill(answer);
    await (await answered).finished();
    await nextPaint(page);
    await expectSameField();
  });

  for (const isGone of [false, true]) {
    test(`a record opened between two reloads ${isGone ? "closes when the next one no longer has it" : "shows what the next one brings"}`, async ({ page }) => {
      const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD, LATE_RECORD], reads: 0 };
      await mockCollection(page, stored);
      const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => PUSHED);
      const sync = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => ({ refreshed: true, written: 0, removed: 0, errors: [] }));
      await page.goto(`/collections/${SLUG}`);
      await page.getByTestId("collections-push-calendar").click();
      await page.getByTestId("collections-refresh-feed").click();
      await Promise.all([push.asked, sync.asked]);
      await page.getByText(FIRST_RECORD.title).click();
      await page.getByTestId("collections-detail-edit").click();
      await push.release();
      await expect(page.getByTestId("collections-refresh-note")).toBeVisible();

      const reads = await collectReads(page);
      await page.getByTestId("collections-editor-cancel").click();
      await expect.poll(() => reads.length).toBe(1);
      await sync.release();
      await expect.poll(() => reads.length).toBe(2);
      await reads[0]?.fulfill({ json: { collection: stored.collection, items: stored.items } });
      const detail = page.getByTestId("collections-record-modal");
      await page.getByText(FIRST_RECORD.title).click();
      await expect(detail.getByText(FIRST_RECORD.title)).toBeVisible();
      const changed = { ...FIRST_RECORD, title: "Changed story" };
      await reads[1]?.fulfill({ json: { collection: stored.collection, items: isGone ? [LATE_RECORD] : [changed, LATE_RECORD] } });
      if (isGone) await expect(detail).toHaveCount(0);
      else await expect(detail.getByText(changed.title)).toBeVisible();
    });
  }

  test("a failed save shows after the form that was opened meanwhile", async ({ page }) => {
    await mockCollection(page, { collection: CALENDAR, items: [FIRST_RECORD], reads: 0 });
    const save = await holdRoute(page, `/api/collections/${SLUG}/items`, () => ({ error: "disk is full" }), 500);
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await openTodaysForm(page);
    await page.getByTestId("collections-editor-save").click();
    await save.asked;
    await page.getByTestId("collection-day-view-create").click();
    const expectSameField = await typeTitle(page, "My own");
    const failed = page.waitForResponse((response) => response.status() === 500);
    await save.release();
    await (await failed).finished();
    await nextPaint(page);
    await expectSameField();
    await expect(page.getByText(/disk is full/)).toHaveCount(0);
    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByText(/disk is full/)).toBeVisible();
  });

  for (const fails of [false, true]) {
    test(`a save that ends after a later form was saved ${fails ? "shows its failure" : "leaves that record open"}`, async ({ page }) => {
      const stored: StoredCollection = { collection: CALENDAR, items: [LATE_RECORD], reads: 0 };
      await mockCollection(page, stored);
      const saves: Route[] = [];
      await page.route(
        (url) => url.pathname === `/api/collections/${SLUG}/items`,
        (route) => {
          saves.push(route);
        },
      );
      await page.goto(`/collections/${SLUG}`);
      await page.getByTestId("collection-view-toggle-calendar").click();
      await openTodaysForm(page);
      await page.getByTestId("collections-editor-save").click();
      await expect.poll(() => saves.length).toBe(1);
      await page.getByTestId("collection-day-view-create").click();
      await page.getByTestId("collections-editor-save").click();
      await expect.poll(() => saves.length).toBe(2);
      await saves[1]?.fulfill({ json: { itemId: LATE_RECORD.id, item: LATE_RECORD } });
      await expect(page.getByTestId("collections-detail-title")).toHaveText(LATE_RECORD.id);

      stored.items = [FIRST_RECORD, LATE_RECORD];
      const readsBefore = stored.reads;
      await saves[0]?.fulfill(fails ? { status: 500, json: { error: "disk is full" } } : { json: { itemId: FIRST_RECORD.id, item: FIRST_RECORD } });
      if (fails) {
        await expect(page.getByText(/disk is full/)).toBeVisible();
        return;
      }
      await expect.poll(() => stored.reads).toBe(readsBefore + 1);
      await nextPaint(page);
      await expect(page.getByTestId("collections-detail-title")).toHaveText(LATE_RECORD.id);
      await page.getByTestId("collections-detail-close").click();
      await page.getByTestId("collection-view-toggle-table").click();
      await expect(page.getByText(FIRST_RECORD.title)).toBeVisible();
    });
  }

  for (const isEdit of [false, true]) {
    test(`a saved record opens although the save of ${isEdit ? "an edit" : "a new record"} begun earlier ends first`, async ({ page }) => {
      const dated = { ...FIRST_RECORD, day: FIXED_TODAY };
      await mockCollection(page, { collection: LINKED, items: [dated, LATE_RECORD], reads: 0 });
      const path = isEdit ? `/api/collections/${SLUG}/items/${dated.id}` : `/api/collections/${SLUG}/items`;
      const early = await holdRoute(page, path, () => ({ itemId: dated.id, item: dated }));
      await page.goto(`/collections/${SLUG}`);
      await page.getByTestId("collection-view-toggle-calendar").click();
      if (isEdit) {
        await page.getByTestId(`collection-calendar-chip-${dated.id}`).click();
        await page.getByTestId("collections-detail-edit").click();
      } else {
        await openTodaysForm(page);
      }
      await page.getByTestId("collections-editor-save").click();
      await early.asked;
      await page.getByTestId("collection-day-view-create").click();

      await page.route(
        (url) => url.pathname === `/api/collections/${SLUG}/items`,
        (route) => (route.request().postData()?.includes("My own") ? route.fulfill({ json: { itemId: LATE_RECORD.id, item: LATE_RECORD } }) : route.fallback()),
      );
      await page.getByTestId("collections-input-title").fill("My own");
      const people = await holdLinkedRecords(page);
      await page.getByTestId("collections-editor-save").click();
      await people.asked;
      const reads = await collectReads(page);
      await early.release();
      await expect.poll(() => reads.length).toBe(1);
      await releaseLinkedRecords(page, people);
      await page.route(
        (url) => url.pathname === "/api/collections/people",
        (route) => route.fulfill({ json: { collection: { ...CALENDAR, slug: "people" }, items: [] } }),
      );
      await reads[0]?.fulfill({ json: { collection: LINKED, items: [dated, LATE_RECORD] } });
      await expect(page.getByTestId("collections-detail-title")).toHaveText(LATE_RECORD.id);
    });
  }

  test("a record the address asks for between two reloads opens when only the later one has it", async ({ page }) => {
    const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => PUSHED);
    const sync = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => ({ refreshed: true, written: 1, removed: 0, errors: [] }));
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collections-push-calendar").click();
    await page.getByTestId("collections-refresh-feed").click();
    await Promise.all([push.asked, sync.asked]);
    const reads = await collectReads(page);
    await push.release();
    await expect.poll(() => reads.length).toBe(1);
    await sync.release();
    await expect.poll(() => reads.length).toBe(2);
    await reads[0]?.fulfill({ json: { collection: CALENDAR, items: [FIRST_RECORD] } });
    await expect(page.getByText(FIRST_RECORD.title)).toBeVisible();
    await moveTo(page, `/collections/${SLUG}?selected=${FIRST_RECORD.id}`);
    await expect(page.getByTestId("collections-detail-title")).toHaveText(FIRST_RECORD.id);
    await moveTo(page, `/collections/${SLUG}?selected=${LATE_RECORD.id}`);
    await expect(page.getByTestId("collections-record-modal")).toHaveCount(0);
    await reads[1]?.fulfill({ json: { collection: CALENDAR, items: [FIRST_RECORD, LATE_RECORD] } });
    await expect(page.getByTestId("collections-detail-title")).toHaveText(LATE_RECORD.id);
  });

  test("an address left and asked for again wins over a saved record whose read failed", async ({ page }) => {
    const stored: StoredCollection = { collection: CALENDAR, items: [{ ...FIRST_RECORD, day: FIXED_TODAY }, LATE_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => {
      stored.readsFail = false;
      return PUSHED;
    });
    await page.route(
      (url) => url.pathname === `/api/collections/${SLUG}/items`,
      (route) => {
        stored.readsFail = true;
        return route.fulfill({ json: { itemId: LATE_RECORD.id, item: LATE_RECORD } });
      },
    );
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await page.getByTestId(`collection-calendar-chip-${FIRST_RECORD.id}`).click();
    await expect(page).toHaveURL(/selected=first/);
    await page.getByTestId("collection-day-view-create").click();
    await page.getByTestId("collections-editor-save").click();
    await expect(page.getByText(/cannot read/)).toBeVisible();
    await moveTo(page, `/collections/${SLUG}`);
    await nextPaint(page);
    await moveTo(page, `/collections/${SLUG}?selected=${FIRST_RECORD.id}`);
    await nextPaint(page);
    await push.release();
    await expect(page.getByTestId("collections-detail-title")).toHaveText(FIRST_RECORD.id);
  });

  test("a record picked in the calendar stays in the day popup when a cancelled form's save ends", async ({ page }) => {
    await mockCollection(page, { collection: LINKED, items: [{ ...FIRST_RECORD, day: FIXED_TODAY }], reads: 0 });
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => PUSHED);
    const save = await holdRoute(page, `/api/collections/${SLUG}/items`, () => ({ itemId: LATE_RECORD.id, item: LATE_RECORD }));
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await openTodaysForm(page);
    await page.getByTestId("collections-editor-save").click();
    await save.asked;
    await page.getByTestId("collections-editor-cancel").click();
    const people = await holdLinkedRecords(page);
    await push.release();
    await people.asked;
    await page.getByTestId(`collection-calendar-chip-${FIRST_RECORD.id}`).click();
    await expect(page).toHaveURL(/selected=first/);
    const reads = await collectReads(page);
    await save.release();
    await expect.poll(() => reads.length).toBe(1);
    await page.route(
      (url) => url.pathname === "/api/collections/people",
      (route) => route.fulfill({ json: { collection: { ...CALENDAR, slug: "people" }, items: [] } }),
    );
    await reads[0]?.fulfill({ json: { collection: LINKED, items: [{ ...FIRST_RECORD, day: FIXED_TODAY }, LATE_RECORD] } });
    await expect(page.getByTestId("collection-day-view-detail")).toBeVisible();
  });
});

test.describe("what a collection view shows once a reload is done", () => {
  test.beforeEach(async ({ page }) => {
    await mockAllApis(page);
  });

  test("a record picked in the day popup over a form stays there after the held reload", async ({ page }) => {
    const dated = { ...FIRST_RECORD, day: FIXED_TODAY };
    await mockCollection(page, { collection: CALENDAR, items: [dated], reads: 0 });
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => PUSHED);
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await openTodaysForm(page);
    await push.release();
    await expect(page.getByTestId("collections-refresh-note")).toBeVisible();
    const reads = await collectReads(page);
    await page.getByTestId(`collection-day-view-allday-${dated.id}`).click();
    await expect.poll(() => reads.length).toBe(1);
    await expect(page).toHaveURL(/selected=first/);
    await reads[0]?.fulfill({ json: { collection: CALENDAR, items: [dated] } });
    await expect(page.getByTestId("collection-day-view-detail")).toBeVisible();
    await expect(page.getByTestId("collections-record-modal")).toHaveCount(0);
  });

  for (const opensForm of [false, true]) {
    test(`an agent refresh ${opensForm ? "stays with a form opened" : "leaves for its chat without a form"} while linked records are read`, async ({
      page,
    }) => {
      const agentFed = { ...LINKED, schema: { ...LINKED.schema, googleCalendar: undefined, ingest: { kind: "agent" } } };
      await mockCollection(page, { collection: agentFed, items: [FIRST_RECORD], reads: 0 });
      await page.route(
        (url) => url.pathname === `/api/collections/${SLUG}/refresh`,
        (route) => route.fulfill({ json: { refreshed: true, written: 0, errors: [], dispatched: true, chatId: "agent-chat" } }),
      );
      await page.goto(`/collections/${SLUG}`);
      await expect(page.getByText(FIRST_RECORD.title)).toBeVisible();
      const people = await holdLinkedRecords(page);
      await page.getByTestId("collections-refresh-feed").click();
      await people.asked;
      if (!opensForm) {
        await people.release();
        await expect(page).toHaveURL(/\/chat\/agent-chat/);
        return;
      }
      await page.getByTestId("collections-add-item").click();
      const expectSameField = await typeTitle(page, "My own");
      await releaseLinkedRecords(page, people);
      await expect(page.getByTestId("collections-refresh-note")).toBeVisible();
      await expectSameField();
      await expect(page).toHaveURL(new RegExp(`/collections/${SLUG}`));
    });
  }

  test("a new form cancelled in the day popup leaves the day open after a held reload", async ({ page }) => {
    await mockCollection(page, { collection: CALENDAR, items: [{ ...FIRST_RECORD, day: FIXED_TODAY }], reads: 0 });
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => PUSHED);
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-toggle-calendar").click();
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await page.getByTestId(`collection-calendar-chip-${FIRST_RECORD.id}`).click();
    await expect(page).toHaveURL(/selected=first/);
    await page.getByTestId("collection-day-view-create").click();
    await push.release();
    await expect(page.getByTestId("collections-refresh-note")).toBeVisible();
    const read = page.waitForResponse((response) => new URL(response.url()).pathname === `/api/collections/${SLUG}`);
    await page.getByTestId("collections-editor-cancel").click();
    await (await read).finished();
    await expect(page.getByTestId("collection-day-view")).toBeVisible();
    await expect(page.getByTestId("collections-record-modal")).toHaveCount(0);
    await expect(page.getByTestId("collection-day-view-detail")).toHaveCount(0);
  });

  for (const readFails of [false, true]) {
    test(`a form cancelled during its save ${readFails ? "says that the read after it failed" : "shows what was saved"}`, async ({ page }) => {
      const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD], reads: 0 };
      await mockCollection(page, stored);
      const saved = { ...FIRST_RECORD, title: "Saved story" };
      const save = await holdRoute(page, `/api/collections/${SLUG}/items/${FIRST_RECORD.id}`, () => {
        stored.items = [saved];
        stored.readsFail = readFails;
        return { itemId: saved.id, item: saved };
      });
      await page.goto(`/collections/${SLUG}`);
      await page.getByText(FIRST_RECORD.title).click();
      await page.getByTestId("collections-detail-edit").click();
      await page.getByTestId("collections-input-title").fill(saved.title);
      await page.getByTestId("collections-editor-save").click();
      await save.asked;
      await page.getByTestId("collections-editor-cancel").click();
      await save.release();
      if (readFails) {
        await expect(page.getByText(/cannot read/)).toBeVisible();
        await expect(page.getByTestId("collections-record-modal")).toHaveCount(0);
        return;
      }
      await expect(page.getByTestId("collections-record-modal").getByText(saved.title)).toBeVisible();
      await expect(page.getByTestId("collections-detail-title")).toHaveText(saved.id);
    });
  }

  test("a custom view reads its records again after a form was cancelled during its save", async ({ page }) => {
    const view = { id: "list", label: "List", file: "views/list.html", capabilities: ["read"] };
    await mockCollection(page, { collection: { ...CALENDAR, schema: { ...CALENDAR.schema, views: [view] } }, items: [FIRST_RECORD], reads: 0 });
    await page.route(
      (url) => url.pathname === `/api/collections/${SLUG}/view-token`,
      (route) =>
        route.fulfill({
          json: { token: "tok", exp: FIXED_NOW.getTime() + ONE_HOUR_MS, dataUrl: `/api/collections/${SLUG}/view-data`, capabilities: ["read"] },
        }),
    );
    let framesLoaded = 0;
    await page.route(
      (url) => url.pathname === `/api/collections/${SLUG}/view-file`,
      (route) => {
        framesLoaded += 1;
        return route.fulfill({ contentType: "text/html", body: "<!doctype html><html><head></head><body>list</body></html>" });
      },
    );
    const save = await holdRoute(page, `/api/collections/${SLUG}/items`, () => ({ itemId: LATE_RECORD.id, item: LATE_RECORD }));
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collection-view-custom-list").click();
    await expect.poll(() => framesLoaded).toBe(1);
    await page.getByTestId("collections-add-item").click();
    await page.getByTestId("collections-editor-save").click();
    await save.asked;
    await page.getByTestId("collections-editor-cancel").click();
    await save.release();
    await expect.poll(() => framesLoaded).toBe(2);
  });

  for (const closing of ["cancelled", "saved", "saved, and the read after it fails"]) {
    test(`two failures behind one form both show once it is ${closing}`, async ({ page }) => {
      const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD], reads: 0 };
      await mockCollection(page, stored);
      const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => ({ error: "calendar is away" }), 500);
      const save = await holdRoute(page, `/api/collections/${SLUG}/items`, () => ({ error: "disk is full" }), 500);
      await page.goto(`/collections/${SLUG}`);
      await page.getByTestId("collections-push-calendar").click();
      await push.asked;
      await page.getByTestId("collection-view-toggle-calendar").click();
      await openTodaysForm(page);
      await page.getByTestId("collections-editor-save").click();
      await save.asked;
      await page.getByTestId("collection-day-view-create").click();
      const expectSameField = await typeTitle(page, "My own");
      for (const operation of [save, push]) {
        const failed = page.waitForResponse((response) => response.status() === 500);
        await operation.release();
        await (await failed).finished();
      }
      await nextPaint(page);
      await expectSameField();

      await page.route(
        (url) => url.pathname === `/api/collections/${SLUG}/items`,
        (route) => route.fulfill({ json: { itemId: FIRST_RECORD.id, item: FIRST_RECORD } }),
      );
      stored.readsFail = closing.endsWith("fails");
      await page.getByTestId(closing === "cancelled" ? "collections-editor-cancel" : "collections-editor-save").click();
      await expect(page.getByText(/disk is full \/ calendar is away/)).toBeVisible();
    });
  }

  test("the record the address asks for opens once linked records are read", async ({ page }) => {
    await mockCollection(page, { collection: LINKED, items: [FIRST_RECORD, LATE_RECORD], reads: 0 });
    const people = await holdLinkedRecords(page);
    await page.goto(`/collections/${SLUG}?selected=${FIRST_RECORD.id}`);
    await people.asked;
    await expect(page.getByText(LATE_RECORD.title)).toBeVisible();
    await expect(page.getByTestId("collections-record-modal")).toHaveCount(0);
    await releaseLinkedRecords(page, people);
    await expect(page.getByTestId("collections-detail-title")).toHaveText(FIRST_RECORD.id);
  });

  test("the read after a save follows an address that asks for another record during it", async ({ page }) => {
    const stored: StoredCollection = { collection: CALENDAR, items: [FIRST_RECORD, LATE_RECORD], reads: 0 };
    await mockCollection(page, stored);
    await page.route(
      (url) => url.pathname === `/api/collections/${SLUG}/items/${FIRST_RECORD.id}`,
      (route) => route.fulfill({ json: { itemId: FIRST_RECORD.id, item: FIRST_RECORD } }),
    );
    await page.goto(`/collections/${SLUG}`);
    await page.getByText(FIRST_RECORD.title).click();
    await page.getByTestId("collections-detail-edit").click();
    const reads = await collectReads(page);
    await page.getByTestId("collections-editor-save").click();
    await expect.poll(() => reads.length).toBe(1);
    await moveTo(page, `/collections/${SLUG}?selected=${LATE_RECORD.id}`);
    await reads[0]?.fulfill({ json: { collection: stored.collection, items: stored.items } });
    await expect(page.getByTestId("collections-detail-title")).toHaveText(LATE_RECORD.id);
  });

  test("a problem the push reports shows after the form, also with a search that matches nothing", async ({ page }) => {
    await mockCollection(page, { collection: CALENDAR, items: [FIRST_RECORD], reads: 0 });
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => ({
      pushed: false,
      created: 0,
      updated: 0,
      conflicts: 0,
      localDeletes: 0,
      skipped: [],
      errors: ["account not linked"],
    }));
    await page.goto(`/collections/${SLUG}`);
    await page.getByRole("textbox", { name: /Search records/ }).fill("nothing like this");
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await page.getByTestId("collections-add-item").click();
    await push.release();
    await expect(page.getByTestId("collections-push-calendar")).toBeEnabled();
    await page.getByTestId("collections-editor-cancel").click();
    await expect(page.getByTestId("collections-inline-error")).toContainText("account not linked");
    await expect(page.getByTestId("collections-inline-error")).not.toContainText("Couldn't save change");
  });

  test("another operation's error is still shown after the held reload", async ({ page }) => {
    const stored: StoredCollection = { collection: LINKED, items: [FIRST_RECORD, LATE_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const push = await holdRoute(page, `/api/collections/${SLUG}/calendar-push`, () => ({ error: "google is down" }), 500);
    const deletion = await holdRoute(page, `/api/collections/${SLUG}/items/${FIRST_RECORD.id}`, () => ({ deleted: true, itemId: FIRST_RECORD.id }));
    await page.goto(`/collections/${SLUG}`);
    await page.getByTestId("collections-push-calendar").click();
    await push.asked;
    await page.getByText(FIRST_RECORD.title).click();
    await page.getByTestId("collections-detail-remove").click();
    await page.getByTestId("host-confirm-ok").click();
    await deletion.asked;
    await page.getByTestId("collections-detail-edit").click();
    const answered = page.waitForResponse((response) => response.request().method() === "DELETE");
    await deletion.release();
    await answered;
    await push.release();
    await expect(page.getByTestId("collections-push-calendar")).toBeEnabled();
    const people = await holdLinkedRecords(page);
    await page.getByTestId("collections-editor-cancel").click();
    await people.asked;
    await expect(page.getByText(/google is down/)).toBeVisible();
    await releaseLinkedRecords(page, people);
    await expect(page.getByText(/google is down/)).toBeVisible();
  });

  test("a feed emptied while a form is open is refreshed once the form closes", async ({ page }) => {
    const stored: StoredCollection = { collection: FEED, items: [FIRST_RECORD], reads: 0 };
    await mockCollection(page, stored);
    const refresh = await holdRoute(page, `/api/collections/${SLUG}/refresh`, () => ({ refreshed: true, written: 0, removed: 0, errors: [] }));
    const deletion = await holdRoute(page, `/api/collections/${SLUG}/items/${FIRST_RECORD.id}`, () => {
      stored.items = [];
      return { deleted: true, itemId: FIRST_RECORD.id };
    });
    await page.goto(`/feeds/${SLUG}`);
    await page.getByText(FIRST_RECORD.title).click();
    await page.getByTestId("collections-detail-remove").click();
    await page.getByTestId("host-confirm-ok").click();
    await deletion.asked;
    await page.getByTestId("collections-detail-close").click();
    await page.getByTestId("collections-add-item").click();
    const answered = page.waitForResponse((response) => response.request().method() === "DELETE");
    await deletion.release();
    await answered;
    await page.getByTestId("collections-editor-cancel").click();
    await refresh.asked;
    await refresh.release();
    await expect(page.getByTestId("collections-refresh-feed")).toBeEnabled();
  });
});
