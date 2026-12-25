// What is typed in the journal's edit form and in the opening-balances form
// stays when the same book changes elsewhere (another tab, an agent), which
// reaches the page as an event on the book's channel (#3917).

import { test, expect, type Locator, type Page, type Route } from "@playwright/test";
import { ACCOUNTING_ACTIONS, ACCOUNTING_BOOKS_CHANNEL, BOOK_EVENT_KINDS, bookChannel } from "@mulmoclaude/accounting-plugin/shared";
import { mockAllApis } from "../fixtures/api";
import { mockAccountingApi, makeAccountingToolResult, type AccountingSeedBook, type FakeAccount, type SeedJournalEntry } from "../fixtures/accounting";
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

/** Resolves once the page has drawn what it last received. */
async function repainted(page: Page): Promise<void> {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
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
    /** The next request for `action` is answered with `json`, but only once
     *  `answer` is called; the ones after it are answered as usual. */
    late: (action: string, json: Record<string, unknown>) => {
      let asked = false;
      let release = (): void => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      const answered = page.waitForResponse((response) => response.headers()["x-late"] === action);
      handlers.set(action, async (route) => {
        handlers.delete(action);
        asked = true;
        await released;
        await route.fulfill({ json, headers: { "x-late": action } });
      });
      return {
        asked: () => asked,
        answer: async () => {
          release();
          await (await answered).finished();
          await repainted(page);
        },
      };
    },
    /** Every request for `action` waits until the returned function is called. */
    hold: (action: string) => {
      let release = (): void => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      let waiting = 0;
      handlers.set(action, async (route) => {
        waiting += 1;
        await released;
        await route.fallback();
      });
      return {
        waiting: () => waiting,
        release: () => {
          handlers.delete(action);
          release();
        },
      };
    },
  };
}

type Interceptor = Awaited<ReturnType<typeof interceptAccounting>>;

/** Points the view on screen at another project's card, without mounting it
 *  anew. The plugin supports that; this app gives every card its own view. */
async function pointAtProject(page: Page, project: string, initialTab: string): Promise<void> {
  const data = { kind: "accounting-app", action: "openBook", bookId: BOOK_ID, initialTab, scope: project };
  await page.getByTestId("accounting-app").evaluate(
    (element, card) => {
      if (!("__vueParentComponent" in element)) throw new Error("not a development build of Vue");
      let instance: unknown = element.__vueParentComponent;
      while (typeof instance === "object" && instance !== null && "props" in instance && "parent" in instance) {
        const { props } = instance;
        if (typeof props === "object" && props !== null && "selectedResult" in props) {
          props.selectedResult = card;
          return;
        }
        instance = instance.parent;
      }
      throw new Error("no view with a card");
    },
    { uuid: `card-${project}`, toolName: "manageAccounting", message: project, data },
  );
}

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
  const markVoided = (entryId: string): void => {
    add({ id: `marker-${entryId}`, date: "2026-04-10", kind: "void-marker" });
    const marker = state.entriesByBook.get(BOOK_ID)?.find((saved) => saved.id === `marker-${entryId}`);
    if (marker) marker.voidedEntryId = entryId;
  };
  return { state, api, publish, publishChange, add, replaceOpening, markVoided };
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

  test("cannot be saved over an entry voided elsewhere, and not while that is unknown", async ({ page }) => {
    const { api, markVoided, publishChange } = await openBook(page, BOOKS, "journal");
    const update = page.getByTestId("accounting-entry-submit");
    const warning = page.getByTestId("accounting-entry-voided-elsewhere");
    await startEdit(page);
    await expect(update).toBeEnabled();

    const held = api.hold(ACCOUNTING_ACTIONS.getJournalEntries);
    markVoided(ENTRY_ID);
    await publishChange();
    await expect.poll(held.waiting).toBe(1);
    await expect(update).toBeDisabled();

    api.fail(ACCOUNTING_ACTIONS.getJournalEntries, "journal unreadable");
    await publishChange();
    await expect(page.getByText("journal unreadable")).toBeVisible();
    await expect(update).toBeDisabled();
    await expect(warning).toHaveCount(0);

    held.release();
    await publishChange();
    await expect(warning).toBeVisible();
    await expect(update).toBeDisabled();

    api.fail(ACCOUNTING_ACTIONS.getJournalEntries, "journal unreadable");
    await publishChange();
    await expect(page.getByText("journal unreadable")).toBeVisible();
    await expect(warning).toBeVisible();
    await expect(memo(page)).toHaveValue("typed memo");
    expect(api.sent(ACCOUNTING_ACTIONS.voidEntry)).toHaveLength(0);
  });

  test("saves what was on screen at Update, once, whatever happens between its two requests", async ({ page }) => {
    const { api, markVoided, publishChange } = await openBook(page, BOOKS, "journal");
    await startEdit(page);
    api.fail(ACCOUNTING_ACTIONS.addEntries, "add refused");
    api.handlers.set(ACCOUNTING_ACTIONS.voidEntry, async (route) => {
      markVoided(ENTRY_ID);
      await publishChange();
      await expect(page.getByTestId(`accounting-journal-row-voided-${ENTRY_ID}`)).toBeVisible();
      await expect(page.getByTestId("accounting-entry-voided-elsewhere")).toHaveCount(0);
      await memo(page).fill("typed too late");
      await page.getByTestId("accounting-entry-date").fill("2026-04-28");
      await page.getByTestId("accounting-entry-line-debit-0").fill("99");
      await page.getByTestId("accounting-entry-line-credit-1").fill("99");
      await route.fulfill({ json: { bookId: BOOK_ID } });
    });

    await page.getByTestId("accounting-entry-submit").click();

    await expect(page.getByTestId("accounting-entry-error")).toContainText("add refused");
    await expect(page.getByTestId("accounting-entry-submit")).toBeDisabled();
    expect(api.sent(ACCOUNTING_ACTIONS.voidEntry)).toHaveLength(1);
    const { date, lines } = entry(ENTRY_ID);
    expect(api.sent(ACCOUNTING_ACTIONS.addEntries)).toMatchObject([{ entries: [{ memo: "typed memo", date, lines, replacesEntryId: ENTRY_ID }] }]);
  });

  test("sends both requests of one Update to the project it was pressed in", async ({ page }) => {
    const { api } = await openBook(page, BOOKS, "journal");
    await pointAtProject(page, "project-a", "journal");
    await startEdit(page);
    const held = api.hold(ACCOUNTING_ACTIONS.voidEntry);
    await page.getByTestId("accounting-entry-submit").click();
    await expect.poll(held.waiting).toBe(1);

    await pointAtProject(page, "project-b", "journal");
    await expect.poll(() => api.sent(ACCOUNTING_ACTIONS.getJournalEntries).some((body) => body.project === "project-b")).toBe(true);
    held.release();

    await expect.poll(() => api.sent(ACCOUNTING_ACTIONS.addEntries).length).toBe(1);
    expect(api.sent(ACCOUNTING_ACTIONS.voidEntry)).toMatchObject([{ project: "project-a", bookId: BOOK_ID }]);
    expect(api.sent(ACCOUNTING_ACTIONS.addEntries)).toMatchObject([{ project: "project-a", bookId: BOOK_ID }]);
  });

  async function removeOpening({ state, publishChange }: Awaited<ReturnType<typeof openBook>>): Promise<void> {
    const entries = state.entriesByBook.get(BOOK_ID) ?? [];
    state.entriesByBook.set(
      BOOK_ID,
      entries.filter((saved) => saved.kind !== "opening"),
    );
    await publishChange();
  }

  for (const kind of ["edited", "new"]) {
    test(`the form of ${kind === "new" ? "a new" : "an edited"} entry stays while the book has no opening, which is asked for once it is closed`, async ({
      page,
    }) => {
      const book = await openBook(page, BOOKS, "journal");
      if (kind === "edited") await startEdit(page);
      else await page.getByTestId("accounting-journal-new-entry").click();
      const field = page.getByTestId("accounting-entry-memo");
      await field.fill("typed memo");

      await removeOpening(book);

      await expect(page.getByTestId("accounting-tab-opening")).toBeVisible();
      await expect(field).toHaveValue("typed memo");
      await page.getByTestId("accounting-entry-cancel-edit").click();
      await expect(page.getByTestId("accounting-opening-form")).toBeVisible();
    });
  }

  test("a book without an opening does not send the next one to its opening tab", async ({ page }) => {
    const other = { id: OTHER_BOOK_ID, name: "Other", withEmptyOpening: true };
    const book = await openBook(page, [...BOOKS, other], "journal");
    await startEdit(page);
    await removeOpening(book);
    await expect(page.getByTestId("accounting-tab-opening")).toBeVisible();

    const held = book.api.hold(ACCOUNTING_ACTIONS.getOpeningBalances);
    await page.getByTestId("accounting-book-select").selectOption(OTHER_BOOK_ID);
    await expect.poll(held.waiting).toBe(1);
    await repainted(page);
    await expect(page.getByTestId("accounting-journal-new-entry")).toBeVisible();
    held.release();
    await expect(page.getByTestId("accounting-tab-opening")).toHaveCount(0);
    await expect(page.getByTestId("accounting-journal-new-entry")).toBeVisible();
  });

  test("an update never leaves out lines on accounts added elsewhere", async ({ page }) => {
    const { state, api, publishChange } = await openBook(page, BOOKS, "journal");
    await startEdit(page);
    const update = page.getByTestId("accounting-entry-submit");
    await expect(update).toBeEnabled();
    await page.getByTestId("accounting-entry-cancel-edit").click();

    const before = state.accountsByBook.get(BOOK_ID) ?? [];
    const old = api.late(ACCOUNTING_ACTIONS.getAccounts, { bookId: BOOK_ID, accounts: before });
    const target = (state.entriesByBook.get(BOOK_ID) ?? []).find((saved) => saved.id === ENTRY_ID);
    target?.lines.push({ accountCode: "1900", debit: 3 }, { accountCode: "3900", credit: 3 });
    state.accountsByBook.set(BOOK_ID, [...before, { code: "1900", name: "Other cash", type: "asset" }, { code: "3900", name: "Other equity", type: "equity" }]);
    await publishChange();
    await expect(page.getByTestId("accounting-journal-table")).toContainText("1900");
    await page.getByTestId(`accounting-edit-${ENTRY_ID}`).click();
    await memo(page).fill("typed memo");
    await expect(update).toBeDisabled();

    await expect.poll(old.asked).toBe(true);
    // First an answer from before the accounts were added, then the full one.
    await old.answer();
    await expect(update).toBeDisabled();
    await publishChange();

    await expect(update).toBeEnabled();
    await update.click();
    await expect.poll(() => api.sent(ACCOUNTING_ACTIONS.addEntries).length).toBe(1);
    const [sent] = api.sent(ACCOUNTING_ACTIONS.addEntries);
    expect(sent).toMatchObject({ entries: [{ lines: [{ accountCode: "1000" }, { accountCode: "4000" }, { accountCode: "1900" }, { accountCode: "3900" }] }] });
  });

  test("an answer about the opening that is out of date does not open its tab", async ({ page }) => {
    const { api, publishChange } = await openBook(page, BOOKS, "journal");
    await expect(page.getByTestId(`accounting-journal-row-${ENTRY_ID}`)).toBeVisible();
    const stale = api.late(ACCOUNTING_ACTIONS.getOpeningBalances, { bookId: BOOK_ID, opening: null });
    await publishChange();
    await expect.poll(stale.asked).toBe(true);
    const newer = page.waitForResponse((response) => response.request().postDataJSON?.()?.action === ACCOUNTING_ACTIONS.getOpeningBalances);
    await publishChange();
    await (await newer).finished();

    await stale.answer();

    await expect(page.getByTestId(`accounting-journal-row-${ENTRY_ID}`)).toBeVisible();
    await expect(page.getByTestId("accounting-opening-form")).toHaveCount(0);
  });
});

test.describe("Accounting — opening balances being typed", () => {
  const saved = [{ id: BOOK_ID, name: "Drafts", entries: [opening("opening-saved", 7)] }];
  const empty = [{ id: BOOK_ID, name: "Drafts" }];
  const debit = (page: Page) => page.getByTestId("accounting-opening-debit-1000");
  const credit = (page: Page) => page.getByTestId("accounting-opening-credit-3000");
  const asOf = (page: Page) => page.getByTestId("accounting-opening-asof");
  const changed = (page: Page) => page.getByTestId("accounting-opening-changed-elsewhere");
  const save = (page: Page) => page.getByTestId("accounting-opening-submit");
  const otherAccounts: FakeAccount[] = [
    { code: "1900", name: "Other cash", type: "asset" },
    { code: "3900", name: "Other equity", type: "equity" },
  ];
  const otherOpening = {
    ...opening("opening-other", 21),
    lines: [
      { accountCode: "1900", debit: 21 },
      { accountCode: "3900", credit: 21 },
    ],
  };
  const otherDebit = (page: Page) => page.getByTestId("accounting-opening-debit-1900");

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

  test("while the book is being read again, typing stays and saving waits for the answer", async ({ page }) => {
    const { api, replaceOpening, publishChange } = await openBook(page, saved, "opening");
    await expect(debit(page)).toHaveValue("7");
    await expect(save(page)).toBeEnabled();

    // The page reads the opening for its tabs and for the form.
    const held = api.hold(ACCOUNTING_ACTIONS.getOpeningBalances);
    replaceOpening(opening("opening-elsewhere", 9));
    await publishChange();
    await expect.poll(held.waiting).toBeGreaterThanOrEqual(2);
    await expect(save(page)).toBeDisabled();
    await asOf(page).fill("2026-02-03");
    held.release();

    await expect(changed(page)).toBeVisible();
    await expect(asOf(page)).toHaveValue("2026-02-03");
    await expect(save(page)).toBeEnabled();
  });

  /** Types an amount and leaves the field, as going on to the next one does. */
  async function enter(field: Locator, amount: string): Promise<void> {
    await field.fill(amount);
    await field.blur();
  }

  /** Replaces the opening elsewhere and waits until the form has read it. */
  async function replacedElsewhere(page: Page, { replaceOpening, publishChange }: Awaited<ReturnType<typeof openBook>>, seed: SeedJournalEntry): Promise<void> {
    replaceOpening(seed);
    await publishChange();
    await expect(page.getByTestId("accounting-opening-existing")).toHaveAttribute("data-entry-id", seed.id);
  }

  for (const fileFirst of [false, true]) {
    test(`a draft and the file that come to say the same, ${fileFirst ? "file" : "draft"} first, are no draft any more`, async ({ page }) => {
      const book = await openBook(page, saved, "opening");
      await expect(save(page)).toBeEnabled();
      await enter(debit(page), "9");
      if (!fileFirst) await enter(credit(page), "9");
      await replacedElsewhere(page, book, opening("opening-same", 9));
      if (fileFirst) {
        await expect(changed(page)).toBeVisible();
        await enter(credit(page), "9");
      }
      await expect(changed(page)).toHaveCount(0);

      // Back to the amounts of before: a new draft, not an undo.
      await enter(debit(page), "7");
      await enter(credit(page), "7");
      await replacedElsewhere(page, book, opening("opening-later", 13));
      await expect(changed(page)).toBeVisible();
      await expect(debit(page)).toHaveValue("7");
      await enter(debit(page), "13");
      await enter(credit(page), "13");
      await replacedElsewhere(page, book, opening("opening-last", 15));
      await expect(debit(page)).toHaveValue("15");
    });
  }

  test("an amount half typed stays though it says the same as the file, and an undone one follows it", async ({ page }) => {
    const book = await openBook(page, saved, "opening");
    await expect(save(page)).toBeEnabled();
    await enter(debit(page), "9");
    await replacedElsewhere(page, book, opening("opening-same", 9));
    await expect(changed(page)).toBeVisible();
    await credit(page).press("ControlOrMeta+a");
    await credit(page).pressSequentially("9");
    await replacedElsewhere(page, book, opening("opening-later", 13));
    await expect(changed(page)).toBeVisible();
    await expect(credit(page)).toHaveValue("9");
    await credit(page).pressSequentially("5");
    await credit(page).blur();
    await expect(credit(page)).toHaveValue("95");

    await enter(debit(page), "7");
    await enter(credit(page), "7");
    await expect(debit(page)).toHaveValue("13");
    await expect(credit(page)).toHaveValue("13");
  });

  const noLongerOffered: Record<string, Partial<FakeAccount>> = { deactivated: { active: false }, "of another type": { type: "expense" } };
  for (const [kind, change] of Object.entries(noLongerOffered)) {
    test(`amounts on accounts that are ${kind} now stay on screen and in the save`, async ({ page }) => {
      const { state, api, publishChange } = await openBook(page, empty, "opening");
      await expect(save(page)).toBeEnabled();
      await enter(debit(page), "9");
      await enter(credit(page), "9");
      const chart = state.accountsByBook.get(BOOK_ID) ?? [];
      const changedCodes = ["1000", "3000"];
      const chartNow = chart.map((account) => (changedCodes.includes(account.code) ? { ...account, ...change } : account));
      state.accountsByBook.set(BOOK_ID, [...chartNow, { code: "1901", name: "Never used", type: "asset", active: false }]);
      const read = page.waitForResponse((response) => response.request().postDataJSON?.()?.action === ACCOUNTING_ACTIONS.getAccounts);
      await publishChange();
      await (await read).finished();
      await repainted(page);
      await expect(debit(page)).toHaveValue("9");
      await expect(page.getByTestId("accounting-opening-debit-1901")).toHaveCount(0);
      await save(page).click();
      await expect.poll(() => api.sent(ACCOUNTING_ACTIONS.setOpeningBalances)).toMatchObject([{ lines: opening("sent", 9).lines }]);
    });
  }

  test("an amount being cleared to be typed anew keeps its row, though the account was deactivated", async ({ page }) => {
    const { state, publishChange } = await openBook(page, empty, "opening");
    await expect(save(page)).toBeEnabled();
    await debit(page).pressSequentially("9");
    const chart = state.accountsByBook.get(BOOK_ID) ?? [];
    state.accountsByBook.set(
      BOOK_ID,
      chart.map((account) => (account.code === "1000" ? { ...account, active: false } : account)),
    );
    const read = page.waitForResponse((response) => response.request().postDataJSON?.()?.action === ACCOUNTING_ACTIONS.getAccounts);
    await publishChange();
    await (await read).finished();
    await repainted(page);
    await page.keyboard.press("Backspace");
    await repainted(page);
    await page.keyboard.type("12");
    await expect(debit(page)).toHaveValue("12");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await asOf(page).focus();
    await expect(debit(page)).toHaveCount(0);
  });

  for (const [cash, equity] of [
    ["constructor", "toString"],
    ["hasOwnProperty", "valueOf"],
  ] as const) {
    test(`amounts on accounts named ${cash} and ${equity} are saved, and stay in their own book`, async ({ page }) => {
      const { state, api, replaceOpening } = await openBook(page, [...empty, { id: OTHER_BOOK_ID, name: "Other" }], "opening");
      const chart: FakeAccount[] = [
        { code: cash, name: "Odd cash", type: "asset" },
        { code: equity, name: "Odd equity", type: "equity" },
      ];
      const lines = [
        { accountCode: cash, debit: 7 },
        { accountCode: equity, credit: 7 },
      ];
      state.accountsByBook.set(BOOK_ID, chart);
      state.accountsByBook.set(OTHER_BOOK_ID, chart);
      replaceOpening({ ...opening("opening-odd", 7), lines });
      await page.reload();
      const oddDebit = page.getByTestId(`accounting-opening-debit-${cash}`);
      await expect(oddDebit).toHaveValue("7");
      await expect(save(page)).toBeEnabled();
      await save(page).click();
      await expect.poll(() => api.sent(ACCOUNTING_ACTIONS.setOpeningBalances)).toMatchObject([{ lines }]);

      await page.getByTestId("accounting-book-select").selectOption(OTHER_BOOK_ID);
      await expect(save(page)).toBeEnabled();
      await expect(oddDebit).toHaveValue("");
    });
  }

  test("a first opening voided before its save was answered is asked for again", async ({ page }) => {
    const { state, api } = await openBook(page, empty, "opening");
    await expect(save(page)).toBeEnabled();
    api.handlers.set(ACCOUNTING_ACTIONS.setOpeningBalances, (route) => {
      const openingEntry = { ...opening("opening-voided", 0), lines: [], createdAt: CREATED_AT };
      return route.fulfill({ json: { bookId: BOOK_ID, openingEntry, replacedExisting: false } });
    });
    const held = api.hold(ACCOUNTING_ACTIONS.getOpeningBalances);
    await save(page).click();
    await expect(page.getByTestId("accounting-journal-new-entry")).toBeVisible();
    await expect.poll(held.waiting).toBe(1);
    expect(state.entriesByBook.get(BOOK_ID)).toEqual([]);
    held.release();
    await expect(page.getByTestId("accounting-opening-form")).toBeVisible();
  });

  test("balances on accounts the page still takes for deactivated are shown and saved", async ({ page }) => {
    const { state, api, replaceOpening, publishChange } = await openBook(page, saved, "opening");
    await expect(save(page)).toBeEnabled();
    const chart = state.accountsByBook.get(BOOK_ID) ?? [];
    state.accountsByBook.set(BOOK_ID, [...chart, ...otherAccounts.map((account) => ({ ...account, active: false }))]);
    const read = page.waitForResponse((response) => response.request().postDataJSON?.()?.action === ACCOUNTING_ACTIONS.getAccounts);
    await publishChange();
    await (await read).finished();
    await repainted(page);
    await expect(otherDebit(page)).toHaveCount(0);

    api.fail(ACCOUNTING_ACTIONS.getAccounts, "accounts unreadable");
    replaceOpening(otherOpening);
    await publishChange();
    await expect(otherDebit(page)).toHaveValue("21");
    await otherDebit(page).fill("");
    await expect(save(page)).toBeDisabled();
    await otherDebit(page).fill("21");
    await expect(save(page)).toBeEnabled();
    await save(page).click();
    await expect.poll(() => api.sent(ACCOUNTING_ACTIONS.setOpeningBalances)).toMatchObject([{ lines: otherOpening.lines }]);
  });

  for (const eventFirst of [true, false]) {
    test(`a first opening unlocks the journal though it cannot be read back, ${eventFirst ? "event" : "answer"} first`, async ({ page }) => {
      const { api, publishChange } = await openBook(page, empty, "opening");
      await expect(save(page)).toBeEnabled();
      api.fail(ACCOUNTING_ACTIONS.getOpeningBalances, "opening unreadable");
      api.handlers.set(ACCOUNTING_ACTIONS.setOpeningBalances, async (route) => {
        if (eventFirst) await publishChange();
        if (eventFirst) await expect(page.getByTestId("accounting-opening-load-error")).toBeVisible();
        await route.fallback();
      });
      const reads = () => api.sent(ACCOUNTING_ACTIONS.getOpeningBalances).length;
      const readsAtSave = reads();
      await save(page).click();
      await expect(page.getByTestId("accounting-tab-journal")).toBeVisible();
      await expect(page.getByTestId("accounting-journal-new-entry")).toBeVisible();
      // The save is followed by a read of its own; only one after that shows that the event has arrived.
      if (!eventFirst) await expect.poll(reads).toBe(readsAtSave + 1);
      const readsBefore = reads();
      if (!eventFirst) await publishChange();
      if (!eventFirst) await expect.poll(reads).toBeGreaterThan(readsBefore);
      await repainted(page);

      await page.getByTestId("accounting-journal-new-entry").click();
      await page.getByTestId("accounting-entry-cancel-edit").click();
      await repainted(page);

      await expect(page.getByTestId("accounting-journal-new-entry")).toBeVisible();
      await expect(page.getByTestId("accounting-opening-form")).toHaveCount(0);
    });
  }

  test("an amount half typed is not taken for the one the form was filled with", async ({ page }) => {
    const book = await openBook(page, saved, "opening");
    await expect(save(page)).toBeEnabled();
    await credit(page).press("ControlOrMeta+a");
    await credit(page).pressSequentially("7");
    await replacedElsewhere(page, book, opening("opening-later", 13));
    await expect(changed(page)).toBeVisible();
    await credit(page).pressSequentially("5");
    await credit(page).blur();
    await expect(credit(page)).toHaveValue("75");
    await expect(debit(page)).toHaveValue("7");
  });

  test("an opening with several lines on one account is another one than its last lines", async ({ page }) => {
    const book = await openBook(page, saved, "opening");
    await expect(save(page)).toBeEnabled();
    await enter(debit(page), "9");
    await enter(credit(page), "9");
    const lines = [4, 9].flatMap((amount) => opening("part", amount).lines ?? []);
    await replacedElsewhere(page, book, { ...opening("opening-split", 9), lines });
    await expect(changed(page)).toBeVisible();
    await enter(debit(page), "7");
    await enter(credit(page), "7");
    await expect(debit(page)).toHaveValue("13");
  });

  for (const undone of [false, true]) {
    test(undone ? "an amount typed and put back follows the change" : "a form nobody has typed in follows the change", async ({ page }) => {
      const { replaceOpening, publishChange } = await openBook(page, saved, "opening");
      await expect(debit(page)).toHaveValue("7");
      if (undone) {
        await enter(debit(page), "8");
        await enter(debit(page), "7");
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

  test("a chart of accounts that cannot be read is said, and can be read again", async ({ page }) => {
    const { api } = await openBook(page, saved, "opening", (intercepted) => intercepted.fail(ACCOUNTING_ACTIONS.getAccounts, "accounts unreadable"));
    await expect(page.getByTestId("accounting-accounts-error")).toContainText("accounts unreadable");
    await expect(save(page)).toBeDisabled();

    api.handlers.delete(ACCOUNTING_ACTIONS.getAccounts);
    await page.getByTestId("accounting-accounts-retry").click();

    await expect(debit(page)).toHaveValue("7");
    await expect(save(page)).toBeEnabled();
    await expect(page.getByTestId("accounting-accounts-error")).toHaveCount(0);
  });

  test("lines on accounts added elsewhere are never left out of a save", async ({ page }) => {
    const { state, api, replaceOpening, publishChange } = await openBook(page, saved, "opening");
    await expect(save(page)).toBeEnabled();
    const before = state.accountsByBook.get(BOOK_ID) ?? [];
    const old = api.late(ACCOUNTING_ACTIONS.getAccounts, { bookId: BOOK_ID, accounts: before });
    state.accountsByBook.set(BOOK_ID, [...before, ...otherAccounts]);
    replaceOpening(otherOpening);
    await publishChange();
    await expect(debit(page)).toHaveValue("");
    await expect(save(page)).toBeDisabled();

    await expect.poll(old.asked).toBe(true);
    api.fail(ACCOUNTING_ACTIONS.getAccounts, "accounts unreadable");
    await old.answer();
    await expect(save(page)).toBeDisabled();
    await publishChange();
    await expect(page.getByTestId("accounting-accounts-error")).toBeVisible();
    await expect(save(page)).toBeDisabled();

    api.handlers.delete(ACCOUNTING_ACTIONS.getAccounts);
    await page.getByTestId("accounting-accounts-retry").click();
    await expect(otherDebit(page)).toHaveValue("21");
    await save(page).click();
    await expect.poll(() => api.sent(ACCOUNTING_ACTIONS.setOpeningBalances)).toMatchObject([{ lines: otherOpening.lines }]);
  });

  test("a draft is neither shown nor saved in another book, nor found again on the way back", async ({ page }) => {
    const { api } = await openBook(page, [...empty, { id: OTHER_BOOK_ID, name: "Other" }], "opening");
    await expect(page.getByTestId("accounting-opening-none")).toBeVisible();
    await debit(page).fill("42");

    const held = api.hold(ACCOUNTING_ACTIONS.getOpeningBalances);
    await page.getByTestId("accounting-book-select").selectOption(OTHER_BOOK_ID);
    await expect(page.getByTestId("accounting-opening-none")).toHaveCount(0);
    await expect(save(page)).toBeDisabled();
    await page.getByTestId("accounting-book-select").selectOption(BOOK_ID);
    await expect(save(page)).toBeDisabled();
    held.release();

    await expect(save(page)).toBeEnabled();
    await expect(debit(page)).toHaveValue("");
  });

  test("another book is filled in with its own accounts only, however late the first book's arrive", async ({ page }) => {
    const { state, api, publishChange } = await openBook(page, [...saved, { id: OTHER_BOOK_ID, name: "Other", entries: [otherOpening] }], "opening");
    const own = state.accountsByBook.get(BOOK_ID) ?? [];
    state.accountsByBook.set(OTHER_BOOK_ID, otherAccounts);
    await expect(debit(page)).toHaveValue("7");
    const stale = api.late(ACCOUNTING_ACTIONS.getAccounts, { bookId: BOOK_ID, accounts: own });
    await publishChange();
    await expect.poll(stale.asked).toBe(true);

    const held = api.hold(ACCOUNTING_ACTIONS.getAccounts);
    await page.getByTestId("accounting-book-select").selectOption(OTHER_BOOK_ID);
    await expect(page.getByTestId("accounting-opening-existing")).toBeVisible();
    await expect(debit(page)).toHaveCount(0);
    await expect(save(page)).toBeDisabled();
    held.release();
    await expect(otherDebit(page)).toHaveValue("21");

    await stale.answer();

    await expect(otherDebit(page)).toHaveValue("21");
    await expect(debit(page)).toHaveCount(0);
  });

  test("another project is filled in with its own accounts only, though the book's id is the same", async ({ page }) => {
    const { api } = await openBook(page, saved, "opening");
    await expect(debit(page)).toHaveValue("7");
    await asOf(page).fill("2026-02-03");
    api.handlers.set(ACCOUNTING_ACTIONS.getAccounts, (route) =>
      route.request().postDataJSON().project === "project-b" ? route.fulfill({ json: { bookId: BOOK_ID, accounts: otherAccounts } }) : route.fallback(),
    );
    api.handlers.set(ACCOUNTING_ACTIONS.getOpeningBalances, (route) =>
      route.request().postDataJSON().project === "project-b" ? route.fulfill({ json: { bookId: BOOK_ID, opening: otherOpening } }) : route.fallback(),
    );

    await pointAtProject(page, "project-b", "opening");

    await expect(otherDebit(page)).toHaveValue("21");
    await expect(debit(page)).toHaveCount(0);
    await expect(asOf(page)).toHaveValue("2026-01-01");
    expect(api.sent(ACCOUNTING_ACTIONS.getBooks).some((body) => body.project === "project-b")).toBe(true);
  });

  test("the first book of one project is not opened in the next one", async ({ page }) => {
    const { api } = await openBook(page, [], "opening");
    await page.getByTestId("accounting-new-book-name").fill("First");
    const held = api.hold(ACCOUNTING_ACTIONS.getBooks);
    await page.getByTestId("accounting-new-book-submit").click();
    await expect.poll(held.waiting).toBe(1);
    const other = { id: OTHER_BOOK_ID, name: "Other", currency: "USD", createdAt: CREATED_AT };
    api.handlers.set(ACCOUNTING_ACTIONS.getBooks, (route) => route.fulfill({ json: { books: [other, { ...other, id: BOOK_ID, name: "Drafts" }] } }));
    await pointAtProject(page, "project-b", "settings");
    await expect(page.getByTestId("accounting-book-select")).toHaveValue(BOOK_ID);

    const late = page.waitForResponse((response) => response.request().postDataJSON?.()?.action === ACCOUNTING_ACTIONS.getBooks);
    held.release();
    await (await late).finished();
    await repainted(page);

    await expect(page.getByTestId("accounting-book-select")).toHaveValue(BOOK_ID);
  });

  test("a first book the page has heard of before its creation ended still asks for its opening", async ({ page }) => {
    const { state, api, publish } = await openBook(page, [], "journal");
    const book = { id: BOOK_ID, name: "First", currency: "USD", createdAt: CREATED_AT };
    const created = api.late(ACCOUNTING_ACTIONS.createBook, { book });
    await page.getByTestId("accounting-new-book-name").fill("First");
    await page.getByTestId("accounting-new-book-submit").click();
    await expect.poll(created.asked).toBe(true);
    state.books.push(book);
    state.accountsByBook.set(BOOK_ID, []);
    state.entriesByBook.set(BOOK_ID, []);
    const openingRead = page.waitForResponse((response) => response.request().postDataJSON?.()?.action === ACCOUNTING_ACTIONS.getOpeningBalances);
    await publish(ACCOUNTING_BOOKS_CHANNEL, {});
    await (await openingRead).finished();
    await repainted(page);

    await created.answer();

    await expect(page.getByTestId("accounting-opening-form")).toBeVisible();
    await expect(page.getByTestId("accounting-journal-new-entry")).toHaveCount(0);
  });

  test("a save that ends after the book was left does not close the form of the next one", async ({ page }) => {
    const { api } = await openBook(page, [...saved, { id: OTHER_BOOK_ID, name: "Other" }], "opening");
    await expect(save(page)).toBeEnabled();
    const held = api.hold(ACCOUNTING_ACTIONS.setOpeningBalances);
    await save(page).click();
    await expect.poll(held.waiting).toBe(1);
    await page.getByTestId("accounting-book-select").selectOption(OTHER_BOOK_ID);
    await expect(save(page)).toBeEnabled();
    await debit(page).fill("42");

    const done = page.waitForResponse((response) => response.request().postDataJSON?.()?.action === ACCOUNTING_ACTIONS.setOpeningBalances);
    held.release();
    await (await done).finished();
    await repainted(page);

    await expect(debit(page)).toHaveValue("42");
    expect(api.sent(ACCOUNTING_ACTIONS.setOpeningBalances)).toMatchObject([{ bookId: BOOK_ID }]);
  });

  test("a list of books that is out of date does not take a new book away", async ({ page }) => {
    const { state, api, publish } = await openBook(page, empty, "opening");
    await expect(page.getByTestId("accounting-opening-none")).toBeVisible();
    const stale = api.late(ACCOUNTING_ACTIONS.getBooks, { books: [...state.books] });
    await publish(ACCOUNTING_BOOKS_CHANNEL, {});
    await expect.poll(stale.asked).toBe(true);
    const [first] = state.books;
    if (first) state.books.push({ ...first, id: OTHER_BOOK_ID, name: "Other" });
    state.accountsByBook.set(OTHER_BOOK_ID, state.accountsByBook.get(BOOK_ID) ?? []);
    state.entriesByBook.set(OTHER_BOOK_ID, []);
    await publish(ACCOUNTING_BOOKS_CHANNEL, {});
    await page.getByTestId("accounting-book-select").selectOption(OTHER_BOOK_ID);
    await expect(save(page)).toBeEnabled();
    await debit(page).fill("42");

    await stale.answer();

    await expect(debit(page)).toHaveValue("42");
  });
});
