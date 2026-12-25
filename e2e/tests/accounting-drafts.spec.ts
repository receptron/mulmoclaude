// What is typed in the journal's edit form and in the opening-balances form
// stays when the same book changes elsewhere (another tab, an agent), which
// reaches the page as an event on the book's channel (#3917).

import { test, expect, type Page } from "@playwright/test";
import { BOOK_EVENT_KINDS, bookChannel } from "@mulmoclaude/accounting-plugin/shared";
import { mockAllApis } from "../fixtures/api";
import { mockAccountingApi, makeAccountingToolResult, type AccountingSeedBook } from "../fixtures/accounting";
import { mockPubSubPublisher } from "../fixtures/pubsub";

const SESSION_ID = "accounting-drafts-session";
const BOOK_ID = "book-drafts";
const OTHER_BOOK_ID = "book-other";
const ENTRY_ID = "entry-first";
const SEED_ENTRY = {
  id: ENTRY_ID,
  date: "2026-04-10",
  memo: "saved memo",
  lines: [
    { accountCode: "1000", debit: 5 },
    { accountCode: "4000", credit: 5 },
  ],
};

async function openBook(page: Page, books: readonly AccountingSeedBook[], initialTab: string, beforeLoad: () => Promise<void> = async () => {}) {
  await mockAllApis(page, {
    sessions: [{ id: SESSION_ID, title: "Accounting drafts", roleId: "general", startedAt: "2026-04-14T10:00:00Z", updatedAt: "2026-04-14T10:05:00Z" }],
  });
  const state = await mockAccountingApi(page, { books });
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
  await beforeLoad();
  await page.goto(`/chat/${SESSION_ID}`);
  await expect(page.getByTestId("accounting-app")).toBeVisible();
  // Resolves once the page has read the book again after the event.
  const changeElsewhere = async (action: string): Promise<void> => {
    const refetched = page.waitForResponse(
      (response) => new URL(response.url()).pathname === "/api/accounting" && response.request().postDataJSON()?.action === action,
    );
    await publish(bookChannel(BOOK_ID), { kind: BOOK_EVENT_KINDS.journal, period: "2026-04" });
    await (await refetched).finished();
  };
  return { state, changeElsewhere };
}

test.describe("Accounting — drafts and changes made elsewhere", () => {
  const editForm = (page: Page) => page.getByTestId(`accounting-journal-detail-edit-${ENTRY_ID}`);

  async function startEdit(page: Page): Promise<void> {
    await page.getByTestId(`accounting-journal-row-${ENTRY_ID}`).click();
    await page.getByTestId(`accounting-edit-${ENTRY_ID}`).click();
    await editForm(page).getByTestId("accounting-entry-memo").fill("typed memo");
  }

  test("an entry being edited keeps what was typed, and the table shows the new entry", async ({ page }) => {
    const { state, changeElsewhere } = await openBook(page, [{ id: BOOK_ID, name: "Drafts", withEmptyOpening: true, entries: [SEED_ENTRY] }], "journal");
    await startEdit(page);

    state.entriesByBook.get(BOOK_ID)?.push({ ...SEED_ENTRY, id: "entry-elsewhere", kind: "normal", createdAt: "2026-04-14T10:00:00Z" });
    await changeElsewhere("getJournalEntries");

    await expect(page.getByTestId("accounting-journal-row-entry-elsewhere")).toBeVisible();
    const memo = editForm(page).getByTestId("accounting-entry-memo");
    await expect(memo).toHaveValue("typed memo");
    await expect(memo).toBeFocused();
  });

  test("an entry being edited keeps what was typed when the refetch fails, and the error is shown", async ({ page }) => {
    const { changeElsewhere } = await openBook(page, [{ id: BOOK_ID, name: "Drafts", withEmptyOpening: true, entries: [SEED_ENTRY] }], "journal");
    await startEdit(page);

    await page.route(
      (url) => url.pathname === "/api/accounting",
      (route) =>
        route.request().postDataJSON()?.action === "getJournalEntries"
          ? route.fulfill({ status: 500, json: { error: "journal unreadable" } })
          : route.fallback(),
    );
    await changeElsewhere("getJournalEntries");

    await expect(page.getByText("journal unreadable")).toBeVisible();
    await expect(editForm(page).getByTestId("accounting-entry-memo")).toHaveValue("typed memo");
  });

  test("opening balances being typed stay, and an opening saved elsewhere is announced", async ({ page }) => {
    const { state, changeElsewhere } = await openBook(page, [{ id: BOOK_ID, name: "Drafts" }], "opening");
    await expect(page.getByTestId("accounting-opening-none")).toBeVisible();
    await page.getByTestId("accounting-opening-debit-1000").fill("42");
    await page.getByTestId("accounting-opening-asof").fill("2026-02-03");

    state.entriesByBook
      .get(BOOK_ID)
      ?.push({ id: "opening-elsewhere", date: "2026-01-01", kind: "opening", lines: [{ accountCode: "1000", debit: 7 }], createdAt: "2026-04-14T10:00:00Z" });
    await changeElsewhere("getOpeningBalances");

    await expect(page.getByTestId("accounting-opening-existing")).toBeVisible();
    await expect(page.getByTestId("accounting-opening-debit-1000")).toHaveValue("42");
    await expect(page.getByTestId("accounting-opening-asof")).toHaveValue("2026-02-03");
  });

  test("opening balances nobody has typed in follow the change", async ({ page }) => {
    const { state, changeElsewhere } = await openBook(page, [{ id: BOOK_ID, name: "Drafts" }], "opening");
    await expect(page.getByTestId("accounting-opening-none")).toBeVisible();

    state.entriesByBook
      .get(BOOK_ID)
      ?.push({ id: "opening-elsewhere", date: "2026-01-01", kind: "opening", lines: [{ accountCode: "1000", debit: 7 }], createdAt: "2026-04-14T10:00:00Z" });
    await changeElsewhere("getOpeningBalances");

    await expect(page.getByTestId("accounting-opening-debit-1000")).toHaveValue("7");
    await expect(page.getByTestId("accounting-opening-asof")).toHaveValue("2026-01-01");
  });

  test("what is typed before the saved opening arrives gives way to it", async ({ page }) => {
    let release = (): void => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const entries = [{ id: "opening-saved", date: "2026-01-01", kind: "opening" as const, lines: [{ accountCode: "1000", debit: 7 }] }];
    await openBook(page, [{ id: BOOK_ID, name: "Drafts", entries }], "opening", async () => {
      await page.route(
        (url) => url.pathname === "/api/accounting",
        async (route) => {
          if (route.request().postDataJSON()?.action === "getOpeningBalances") await released;
          await route.fallback();
        },
      );
    });
    await page.getByTestId("accounting-opening-debit-1000").fill("42");
    release();

    await expect(page.getByTestId("accounting-opening-existing")).toBeVisible();
    await expect(page.getByTestId("accounting-opening-debit-1000")).toHaveValue("7");
  });

  test("opening balances typed for one book are not carried into another", async ({ page }) => {
    await openBook(
      page,
      [
        { id: BOOK_ID, name: "Drafts" },
        { id: OTHER_BOOK_ID, name: "Other" },
      ],
      "opening",
    );
    await expect(page.getByTestId("accounting-opening-none")).toBeVisible();
    await page.getByTestId("accounting-opening-debit-1000").fill("42");

    await page.getByTestId("accounting-book-select").selectOption(OTHER_BOOK_ID);
    await expect(page.getByTestId("accounting-opening-debit-1000")).toHaveValue("");
    await page.getByTestId("accounting-book-select").selectOption(BOOK_ID);
    await expect(page.getByTestId("accounting-opening-debit-1000")).toHaveValue("");
  });
});
