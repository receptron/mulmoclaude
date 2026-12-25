// What is typed in the journal's edit form and in the opening-balances form
// stays when the same book changes elsewhere (another tab, an agent), which
// reaches the page as an event on the book's channel (#3917).

import { test, expect, type Page, type Route } from "@playwright/test";
import { ACCOUNTING_ACTIONS, ACCOUNTING_BOOKS_CHANNEL, BOOK_EVENT_KINDS, bookChannel } from "@mulmoclaude/accounting-plugin/shared";
import { mockAllApis } from "../fixtures/api";
import { mockAccountingApi, makeAccountingToolResult, type AccountingSeedBook, type SeedJournalEntry } from "../fixtures/accounting";
import { mockPubSubPublisher } from "../fixtures/pubsub";

const SESSION_ID = "accounting-drafts-session";
const BOOK_ID = "book-drafts";
const OTHER_BOOK_ID = "book-other";
const ENTRY_ID = "entry-first";
const CREATED_AT = "2026-04-14T10:00:00Z";

function entry(entryId: string, amount = 5): SeedJournalEntry {
  return {
    id: entryId,
    date: "2026-04-10",
    memo: "saved memo",
    lines: [
      { accountCode: "1000", debit: amount },
      { accountCode: "4000", credit: amount },
    ],
  };
}

function opening(entryId: string, amount: number, date = "2026-01-01"): SeedJournalEntry & { kind: "opening" } {
  return {
    id: entryId,
    date,
    kind: "opening",
    lines: [
      { accountCode: "1000", debit: amount },
      { accountCode: "3000", credit: amount },
    ],
  };
}

type Handler = (route: Route) => Promise<void>;

/** Lets a test answer, hold or count one accounting action. */
async function interceptAccounting(page: Page) {
  const handlers = new Map<string, Handler>();
  const bodies: Record<string, unknown>[] = [];
  await page.route(
    (url) => url.pathname === "/api/accounting",
    async (route) => {
      const body = route.request().postDataJSON();
      bodies.push(body);
      await (handlers.get(body.action) ?? ((unhandled: Route) => unhandled.fallback()))(route);
    },
  );
  return {
    handlers,
    sent: (action: string) => bodies.filter((body) => body.action === action),
    fail: (action: string, message: string) => handlers.set(action, (route) => route.fulfill({ status: 500, json: { error: message } })),
    /** Every request for `action` waits until the returned function is called. */
    hold: (action: string) => {
      let release = (): void => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      handlers.set(action, async (route) => {
        await released;
        await route.fallback();
      });
      return () => {
        handlers.delete(action);
        release();
      };
    },
  };
}

type Interceptor = Awaited<ReturnType<typeof interceptAccounting>>;

async function openBook(page: Page, books: readonly AccountingSeedBook[], initialTab: string, beforeLoad: (api: Interceptor) => void = () => {}) {
  await mockAllApis(page, {
    sessions: [{ id: SESSION_ID, title: "Accounting drafts", roleId: "general", startedAt: CREATED_AT, updatedAt: CREATED_AT }],
  });
  const state = await mockAccountingApi(page, { books });
  const api = await interceptAccounting(page);
  const { publish } = await mockPubSubPublisher(page);
  await page.route(
    (url) => url.pathname.startsWith("/api/sessions/") && url.pathname !== "/api/sessions",
    (route) =>
      route.fulfill({
        json: [
          { type: "session_meta", roleId: "general", sessionId: SESSION_ID },
          { type: "text", source: "user", message: "Open my books" },
          makeAccountingToolResult({ bookId: BOOK_ID, initialTab }),
        ],
      }),
  );
  beforeLoad(api);
  await page.goto(`/chat/${SESSION_ID}`);
  await expect(page.getByTestId("accounting-app")).toBeVisible();
  const publishChange = () => publish(bookChannel(BOOK_ID), { kind: BOOK_EVENT_KINDS.journal, period: "2026-04" });
  const add = (seed: SeedJournalEntry): void => {
    const saved = { ...seed, kind: seed.kind ?? "normal", lines: (seed.lines ?? []).map((line) => ({ ...line })), createdAt: CREATED_AT };
    state.entriesByBook.get(BOOK_ID)?.push(saved);
  };
  const replaceOpening = (seed: SeedJournalEntry): void => {
    const others = (state.entriesByBook.get(BOOK_ID) ?? []).filter((saved) => saved.kind !== "opening");
    state.entriesByBook.set(BOOK_ID, others);
    add(seed);
  };
  return { state, api, publish, publishChange, add, replaceOpening };
}

test.describe("Accounting journal — an entry being edited", () => {
  const BOOKS = [{ id: BOOK_ID, name: "Drafts", withEmptyOpening: true, entries: [entry("entry-a"), entry("entry-b"), entry(ENTRY_ID)] }];
  const memo = (page: Page) => page.getByTestId(`accounting-journal-detail-edit-${ENTRY_ID}`).getByTestId("accounting-entry-memo");

  async function startEdit(page: Page): Promise<void> {
    await page.getByTestId(`accounting-journal-row-${ENTRY_ID}`).click();
    await page.getByTestId(`accounting-edit-${ENTRY_ID}`).click();
    await memo(page).fill("typed memo");
  }

  test("keeps the text and the focus when an entry is added elsewhere", async ({ page }) => {
    const { add, publishChange } = await openBook(page, BOOKS, "journal");
    await startEdit(page);

    add(entry("entry-elsewhere"));
    await publishChange();

    await expect(page.getByTestId("accounting-journal-row-entry-elsewhere")).toBeVisible();
    await expect(memo(page)).toHaveValue("typed memo");
    await expect(memo(page)).toBeFocused();
  });

  test("keeps the text when a filter leaves the entry out", async ({ page }) => {
    const { api } = await openBook(page, BOOKS, "journal");
    await startEdit(page);

    api.handlers.set(ACCOUNTING_ACTIONS.getJournalEntries, (route) =>
      route.fulfill({ json: { bookId: BOOK_ID, entries: [{ ...entry("entry-filtered"), kind: "normal", createdAt: CREATED_AT }], voidedEntryIds: [] } }),
    );
    await page.getByTestId("accounting-journal-account").selectOption("2000");

    await expect(page.getByTestId("accounting-journal-row-entry-filtered")).toBeVisible();
    await expect(memo(page)).toHaveValue("typed memo");
  });

  test("keeps the focus when a fiscal year changed elsewhere moves the entry to the top", async ({ page }) => {
    const { api, publish } = await openBook(page, BOOKS, "journal");
    await startEdit(page);

    const remaining = ["entry-a", "entry-b"].map((entryId) => ({ ...entry(entryId), kind: "normal", createdAt: CREATED_AT }));
    api.handlers.set(ACCOUNTING_ACTIONS.getJournalEntries, (route) => route.fulfill({ json: { bookId: BOOK_ID, entries: remaining, voidedEntryIds: [] } }));
    api.handlers.set(ACCOUNTING_ACTIONS.getBooks, (route) =>
      route.fulfill({ json: { books: [{ id: BOOK_ID, name: "Drafts", currency: "USD", fiscalYearEnd: 6, createdAt: CREATED_AT }] } }),
    );
    await publish(ACCOUNTING_BOOKS_CHANNEL, {});

    await expect(page.locator("[data-testid^='accounting-journal-row-']").first()).toHaveAttribute("data-testid", `accounting-journal-row-${ENTRY_ID}`);
    await expect(memo(page)).toBeFocused();
    await expect(memo(page)).toHaveValue("typed memo");
  });

  test("keeps the text when the refetch fails, and shows the error", async ({ page }) => {
    const { api, publishChange } = await openBook(page, BOOKS, "journal");
    await startEdit(page);

    api.fail(ACCOUNTING_ACTIONS.getJournalEntries, "journal unreadable");
    await publishChange();

    await expect(page.getByText("journal unreadable")).toBeVisible();
    await expect(memo(page)).toHaveValue("typed memo");
  });

  test("keeps the text when the list of books cannot be read", async ({ page }) => {
    const { api, publish } = await openBook(page, BOOKS, "journal");
    await startEdit(page);

    api.fail(ACCOUNTING_ACTIONS.getBooks, "books unreadable");
    await publish(ACCOUNTING_BOOKS_CHANNEL, {});

    await expect(page.getByTestId("accounting-load-error")).toContainText("books unreadable");
    await expect(memo(page)).toHaveValue("typed memo");
  });

  test("cannot be saved over an entry voided elsewhere", async ({ page }) => {
    const { add, state, publishChange } = await openBook(page, BOOKS, "journal");
    await startEdit(page);
    await expect(page.getByTestId("accounting-entry-submit")).toBeEnabled();

    add({ ...entry("marker"), kind: "void-marker", lines: [] });
    const marker = state.entriesByBook.get(BOOK_ID)?.find((saved) => saved.id === "marker");
    if (marker) marker.voidedEntryId = ENTRY_ID;
    await publishChange();

    await expect(page.getByTestId("accounting-entry-voided-elsewhere")).toBeVisible();
    await expect(page.getByTestId("accounting-entry-submit")).toBeDisabled();
    await expect(memo(page)).toHaveValue("typed memo");
  });

  test("saves what was on screen at Update, once, whatever happens between its two requests", async ({ page }) => {
    const { api, publishChange } = await openBook(page, BOOKS, "journal");
    await startEdit(page);
    api.fail(ACCOUNTING_ACTIONS.addEntries, "add refused");
    api.handlers.set(ACCOUNTING_ACTIONS.voidEntry, async (route) => {
      const reread = page.waitForRequest((request) => request.postDataJSON?.()?.action === ACCOUNTING_ACTIONS.getJournalEntries);
      await publishChange();
      await reread;
      await memo(page).fill("typed too late");
      await route.fallback();
    });

    await page.getByTestId("accounting-entry-submit").click();

    await expect(page.getByTestId("accounting-entry-error")).toContainText("add refused");
    await expect(page.getByTestId("accounting-entry-submit")).toBeDisabled();
    expect(api.sent(ACCOUNTING_ACTIONS.voidEntry)).toHaveLength(1);
    expect(api.sent(ACCOUNTING_ACTIONS.addEntries)).toMatchObject([{ entries: [{ memo: "typed memo", replacesEntryId: ENTRY_ID }] }]);
  });

  test("is not left for the opening tab by an answer that is out of date", async ({ page }) => {
    const { api, publishChange } = await openBook(page, BOOKS, "journal");
    await startEdit(page);
    let answerLate = (): void => {};
    const late = new Promise<void>((resolve) => {
      answerLate = resolve;
    });
    const staleAnswered = page.waitForResponse((response) => response.headers()["x-stale"] === "1");
    api.handlers.set(ACCOUNTING_ACTIONS.getOpeningBalances, async (route) => {
      api.handlers.delete(ACCOUNTING_ACTIONS.getOpeningBalances);
      await late;
      await route.fulfill({ json: { bookId: BOOK_ID, opening: null }, headers: { "x-stale": "1" } });
    });
    await publishChange();
    await expect.poll(() => api.handlers.has(ACCOUNTING_ACTIONS.getOpeningBalances)).toBe(false);
    const newer = page.waitForResponse((response) => response.request().postDataJSON?.()?.action === ACCOUNTING_ACTIONS.getOpeningBalances);
    await publishChange();
    await (await newer).finished();

    answerLate();
    await (await staleAnswered).finished();
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    await expect(memo(page)).toHaveValue("typed memo");
  });
});

test.describe("Accounting — opening balances being typed", () => {
  const saved = [{ id: BOOK_ID, name: "Drafts", entries: [opening("opening-saved", 7)] }];
  const empty = [{ id: BOOK_ID, name: "Drafts" }];
  const debit = (page: Page) => page.getByTestId("accounting-opening-debit-1000");
  const asOf = (page: Page) => page.getByTestId("accounting-opening-asof");
  const changed = (page: Page) => page.getByTestId("accounting-opening-changed-elsewhere");
  const save = (page: Page) => page.getByTestId("accounting-opening-submit");

  test("an amount stays, and an opening saved elsewhere is announced", async ({ page }) => {
    const { add, publishChange } = await openBook(page, empty, "opening");
    await expect(page.getByTestId("accounting-opening-none")).toBeVisible();
    await debit(page).fill("42");

    add(opening("opening-elsewhere", 9));
    await publishChange();

    await expect(page.getByTestId("accounting-opening-existing")).toBeVisible();
    await expect(changed(page)).toBeVisible();
    await expect(debit(page)).toHaveValue("42");
  });

  test("a date stays, and a replacement with the same date is announced", async ({ page }) => {
    const { replaceOpening, publishChange } = await openBook(page, saved, "opening");
    await expect(debit(page)).toHaveValue("7");
    await asOf(page).fill("2026-02-03");

    replaceOpening(opening("opening-elsewhere", 9));
    await publishChange();

    await expect(changed(page)).toBeVisible();
    await expect(asOf(page)).toHaveValue("2026-02-03");
    await expect(debit(page)).toHaveValue("7");
  });

  test("what is typed while the book is being read again stays", async ({ page }) => {
    const { api, replaceOpening, publishChange } = await openBook(page, saved, "opening");
    await expect(debit(page)).toHaveValue("7");

    const release = api.hold(ACCOUNTING_ACTIONS.getOpeningBalances);
    replaceOpening(opening("opening-elsewhere", 9));
    const asked = page.waitForRequest((request) => request.postDataJSON?.()?.action === ACCOUNTING_ACTIONS.getOpeningBalances);
    await publishChange();
    await asked;
    await debit(page).fill("42");
    release();

    await expect(changed(page)).toBeVisible();
    await expect(debit(page)).toHaveValue("42");
  });

  for (const undone of [false, true]) {
    test(undone ? "an amount typed and put back follows the change" : "a form nobody has typed in follows the change", async ({ page }) => {
      const { replaceOpening, publishChange } = await openBook(page, saved, "opening");
      await expect(debit(page)).toHaveValue("7");
      if (undone) {
        await debit(page).fill("8");
        await debit(page).fill("7");
      }

      replaceOpening(opening("opening-elsewhere", 9, "2026-03-04"));
      await publishChange();

      await expect(debit(page)).toHaveValue("9");
      await expect(asOf(page)).toHaveValue("2026-03-04");
      await expect(changed(page)).toHaveCount(0);
    });
  }

  test("nothing can be typed or saved before the opening on file has been read", async ({ page }) => {
    const { api } = await openBook(page, saved, "opening", (intercepted) => intercepted.fail(ACCOUNTING_ACTIONS.getOpeningBalances, "opening unreadable"));
    await expect(page.getByTestId("accounting-opening-load-error")).toContainText("opening unreadable");
    await expect(debit(page)).toBeDisabled();
    await expect(save(page)).toBeDisabled();
    await expect(page.getByTestId("accounting-opening-none")).toHaveCount(0);

    api.handlers.delete(ACCOUNTING_ACTIONS.getOpeningBalances);
    await page.getByTestId("accounting-opening-retry").click();

    await expect(debit(page)).toHaveValue("7");
    await expect(save(page)).toBeEnabled();
  });

  test("a failed read keeps the draft and holds the save until it is read again", async ({ page }) => {
    const { api, publishChange } = await openBook(page, saved, "opening");
    await expect(debit(page)).toHaveValue("7");
    await asOf(page).fill("2026-02-03");
    await expect(save(page)).toBeEnabled();

    api.fail(ACCOUNTING_ACTIONS.getOpeningBalances, "opening unreadable");
    await publishChange();
    await expect(page.getByTestId("accounting-opening-load-error")).toBeVisible();
    await expect(asOf(page)).toHaveValue("2026-02-03");
    await expect(save(page)).toBeDisabled();

    api.handlers.delete(ACCOUNTING_ACTIONS.getOpeningBalances);
    await page.getByTestId("accounting-opening-retry").click();
    await expect(save(page)).toBeEnabled();
    await expect(asOf(page)).toHaveValue("2026-02-03");
  });

  test("a draft is neither shown nor saved in another book, nor found again on the way back", async ({ page }) => {
    const { api } = await openBook(page, [...empty, { id: OTHER_BOOK_ID, name: "Other" }], "opening");
    await expect(page.getByTestId("accounting-opening-none")).toBeVisible();
    await debit(page).fill("42");

    const release = api.hold(ACCOUNTING_ACTIONS.getOpeningBalances);
    await page.getByTestId("accounting-book-select").selectOption(OTHER_BOOK_ID);
    await expect(page.getByTestId("accounting-opening-none")).toHaveCount(0);
    await expect(save(page)).toBeDisabled();
    await page.getByTestId("accounting-book-select").selectOption(BOOK_ID);
    await expect(save(page)).toBeDisabled();
    release();

    await expect(save(page)).toBeEnabled();
    await expect(debit(page)).toHaveValue("");
  });
});
