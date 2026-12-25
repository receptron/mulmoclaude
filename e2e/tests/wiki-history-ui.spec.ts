// E2E for #763 PR 3 / #944 — wiki edit-history UI.
//
// Mocks the three history endpoints exposed by PR 2 plus the wiki
// page fetch, drives the new Content / History tab strip, opens a
// snapshot's detail view, exercises the Restore confirm flow, and
// verifies the success path: tab auto-switches back to Content,
// the success toast appears, and the live page is re-fetched
// (visible because we serve a different body the second time).

import { test, expect, type Page, type Route } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

const SLUG = "history-demo";

const ORIGINAL_BODY = ["---", "title: History Demo", "---", "", "# Original heading", "", "Original body line.", ""].join("\n");

// Includes a `[[another-page]]` wiki link so the toast-bleed test
// can trigger in-app SPA navigation (router.push, not page.goto)
// to exercise the slug-change watcher inside the existing app
// instance.
const RESTORED_BODY = ["---", "title: History Demo", "---", "", "# Restored heading", "", "Restored body line.", "", "See also: [[another-page]]", ""].join(
  "\n",
);

const SNAPSHOT_NEWER = {
  stamp: "2026-04-28T05-19-12-597Z-newer000",
  bytes: 100,
  ts: "2026-04-28T05:19:12.597Z",
  editor: "user" as const,
  reason: "Tweak the heading",
};

const SNAPSHOT_OLDER = {
  stamp: "2026-04-28T05-18-48-677Z-older000",
  bytes: 95,
  ts: "2026-04-28T05:18:48.677Z",
  editor: "llm" as const,
};

const SNAPSHOT_OLDER_CONTENT = {
  ...SNAPSHOT_OLDER,
  meta: {
    title: "History Demo",
    _snapshot_ts: SNAPSHOT_OLDER.ts,
    _snapshot_editor: SNAPSHOT_OLDER.editor,
  },
  body: "# Older heading\n\nOlder body line.\n",
};

const SNAPSHOT_NEWER_CONTENT = {
  ...SNAPSHOT_NEWER,
  meta: {
    title: "History Demo",
    _snapshot_ts: SNAPSHOT_NEWER.ts,
    _snapshot_editor: SNAPSHOT_NEWER.editor,
    _snapshot_reason: SNAPSHOT_NEWER.reason,
  },
  body: "# Restored heading\n\nRestored body line.\n",
};

const hasAction = (body: unknown, action: string): boolean => typeof body === "object" && body !== null && "action" in body && body.action === action;

const isPageLoad = (body: unknown, slug: string): boolean =>
  typeof body === "object" && body !== null && "action" in body && body.action === "page" && "pageName" in body && body.pageName === slug;

interface WikiState {
  livePageBody: string;
  restoreCalls: number;
}

function setupRoutes(page: Page, state: WikiState): Promise<void> {
  return Promise.all([
    // The page-fetch endpoint. Returns the current `livePageBody`,
    // which the restore handler swaps so the post-restore refresh
    // shows the new state.
    page.route(
      (url) => url.pathname === "/api/wiki",
      async (route) => {
        const req = route.request();
        if (req.method() !== "GET" && req.method() !== "POST") return route.fallback();
        return route.fulfill({
          json: {
            data: {
              action: "page",
              title: "History Demo",
              pageName: SLUG,
              pageExists: true,
              content: state.livePageBody,
            },
          },
        });
      },
    ),

    // List endpoint — newest first per server-side contract.
    page.route(
      (url) => url.pathname === `/api/wiki/pages/${SLUG}/history`,
      (route) =>
        route.fulfill({
          json: { slug: SLUG, snapshots: [SNAPSHOT_NEWER, SNAPSHOT_OLDER] },
        }),
    ),

    // Read endpoint — return content based on which stamp was asked.
    page.route(
      (url) => url.pathname.startsWith(`/api/wiki/pages/${SLUG}/history/`) && !url.pathname.endsWith("/restore"),
      (route) => {
        const stamp = decodeURIComponent(route.request().url().split("/history/")[1] ?? "");
        if (stamp === SNAPSHOT_NEWER.stamp) {
          return route.fulfill({ json: { slug: SLUG, snapshot: SNAPSHOT_NEWER_CONTENT } });
        }
        if (stamp === SNAPSHOT_OLDER.stamp) {
          return route.fulfill({ json: { slug: SLUG, snapshot: SNAPSHOT_OLDER_CONTENT } });
        }
        return route.fulfill({ status: 404, json: { error: "unknown stamp" } });
      },
    ),

    // Restore endpoint — flips the live body so the Content tab's
    // re-fetch surfaces the restored state.
    page.route(
      (url) => url.pathname.endsWith("/restore"),
      (route) => {
        state.restoreCalls += 1;
        state.livePageBody = RESTORED_BODY;
        return route.fulfill({
          json: { slug: SLUG, restored: { fromStamp: SNAPSHOT_NEWER.stamp } },
        });
      },
    ),
  ]).then(() => undefined);
}

interface HeldLists {
  requested: () => Promise<void>;
  answer: (snapshots: readonly object[]) => Promise<void>;
  fail: () => Promise<void>;
}

const PARSED_MARK = "e2e-body-parsed";

/** Marks in the page when a response body has been handed to the app. */
async function markParsedBodies(page: Page): Promise<void> {
  await page.addInitScript((mark) => {
    const parse = Response.prototype.json;
    Response.prototype.json = async function json(this: Response) {
      const body: unknown = await parse.call(this);
      performance.mark(`${mark} ${new URL(this.url).pathname}`);
      return body;
    };
  }, PARSED_MARK);
}

const parsedCount =
  (page: Page, pathname: string): (() => Promise<number>) =>
  () =>
    page.evaluate((name) => performance.getEntriesByName(name).length, `${PARSED_MARK} ${pathname}`);

/** Holds every list request of `slug` until the test answers it, oldest first.
 *  An answer returns once the app has handled it: the app goes on in microtasks,
 *  which all run before the page can be asked for its marks. */
async function holdLists(page: Page, slug: string): Promise<HeldLists> {
  const pathname = `/api/wiki/pages/${slug}/history`;
  const held: Route[] = [];
  await markParsedBodies(page);
  await page.route(
    (url) => url.pathname === pathname,
    (route) => {
      held.push(route);
    },
  );
  const requested = (): Promise<void> => expect.poll(() => held.length).toBeGreaterThan(0);
  const listParsed = parsedCount(page, pathname);
  const respond = async (response: { status?: number; json: object }): Promise<void> => {
    await requested();
    const before = await listParsed();
    await held.shift()?.fulfill(response);
    await expect.poll(listParsed).toBeGreaterThan(before);
  };
  return {
    requested,
    answer: (snapshots) => respond({ json: { slug, snapshots } }),
    fail: () => respond({ status: 500, json: { error: "cannot read the history" } }),
  };
}

test.describe("wiki history UI (#763 PR 3 / #944)", () => {
  test("list → detail → restore round trip swaps tab back to Content + shows toast", async ({ page }) => {
    const state: WikiState = { livePageBody: ORIGINAL_BODY, restoreCalls: 0 };
    await mockAllApis(page);
    await setupRoutes(page, state);

    await page.goto(`/wiki/pages/${SLUG}`);

    // Content tab is the default; the original heading should be
    // rendered by marked.
    await expect(page.getByRole("heading", { level: 1, name: "Original heading" })).toBeVisible();

    // Switch to History tab.
    await page.getByTestId("wiki-page-tab-history").click();

    // List shows two rows newest-first.
    await expect(page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`)).toBeVisible();
    await expect(page.getByTestId(`wiki-history-row-${SNAPSHOT_OLDER.stamp}`)).toBeVisible();

    // Click newest row → detail view.
    await page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`).click();
    await expect(page.getByTestId("wiki-history-detail")).toBeVisible();
    await expect(page.getByTestId("wiki-history-detail-reason")).toContainText("Tweak the heading");

    // Diff toggle shows current-vs-this by default; the snapshot's
    // body has "Restored heading" but the live page has "Original
    // heading", so the diff should surface both as add/del lines.
    await expect(page.getByTestId("wiki-history-diff-line-add").first()).toContainText("Restored heading");
    await expect(page.getByTestId("wiki-history-diff-line-del").first()).toContainText("Original heading");

    // Restore → confirm modal → confirm.
    await page.getByTestId("wiki-history-restore-button").click();
    await expect(page.getByTestId("wiki-history-restore-confirm")).toBeVisible();
    await page.getByTestId("wiki-history-restore-confirm-action").click();

    // The success toast appears and the tab snaps back to Content.
    await expect(page.getByTestId("wiki-history-restore-toast")).toBeVisible();
    // Content tab body is now showing the restored heading.
    await expect(page.getByRole("heading", { level: 1, name: "Restored heading" })).toBeVisible();

    expect(state.restoreCalls).toBe(1);
  });

  test("a version is not compared with the page left behind while its own page loads", async ({ page }) => {
    await mockAllApis(page);
    await setupRoutes(page, { livePageBody: ORIGINAL_BODY, restoreCalls: 0 });
    const held: Route[] = [];
    await page.route(
      (url) => url.pathname === "/api/wiki",
      async (route) => {
        const body: unknown = route.request().method() === "POST" ? route.request().postDataJSON() : null;
        if (isPageLoad(body, SLUG)) held.push(route);
        else if (isPageLoad(body, "another-page")) {
          const content = `# Another heading\n\n[[${SLUG}]]\n`;
          await route.fulfill({ json: { data: { action: "page", title: "Another", pageName: "another-page", pageExists: true, content } } });
        } else await route.fallback();
      },
    );

    await page.goto("/wiki/pages/another-page");
    await page.locator(".wiki-content .wiki-link").click();
    await expect.poll(() => held.length).toBe(1);
    await page.getByTestId("wiki-page-tab-history").click();
    await page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`).click();
    await expect(page.getByTestId("wiki-history-no-current")).toBeVisible();
    await expect(page.getByTestId("wiki-history-diff-line-add").first()).toBeVisible();
    await expect(page.getByTestId("wiki-history-detail")).toContainText("Restored heading");
    await expect(page.getByTestId("wiki-history-detail")).not.toContainText("Another heading");

    await page.getByTestId("wiki-history-compare-previous").click();
    await expect(page.getByTestId("wiki-history-diff-line-del").first()).toContainText("Older heading");
    await page.getByTestId("wiki-history-compare-current").click();
    await Promise.all(held.splice(0).map((route) => route.fallback()));
    await expect(page.getByTestId("wiki-history-diff-line-del").first()).toContainText("Original heading");
  });

  test("the only version of a page that fails to load can be read before restoring it", async ({ page }) => {
    await mockAllApis(page);
    await setupRoutes(page, { livePageBody: `# Another heading\n\n[[${SLUG}]]\n`, restoreCalls: 0 });
    await page.route(
      (url) => url.pathname === `/api/wiki/pages/${SLUG}/history`,
      (route) => route.fulfill({ json: { slug: SLUG, snapshots: [SNAPSHOT_OLDER] } }),
    );
    await page.route(
      (url) => url.pathname === "/api/wiki",
      async (route) => {
        const body: unknown = route.request().method() === "POST" ? route.request().postDataJSON() : null;
        if (isPageLoad(body, SLUG)) await route.fulfill({ status: 500, json: { error: "cannot read the page" } });
        else await route.fallback();
      },
    );

    await page.goto("/wiki/pages/another-page");
    await page.locator(".wiki-content .wiki-link").click();
    await expect(page.getByText("cannot read the page")).toBeVisible();
    await page.getByTestId("wiki-page-tab-history").click();
    await page.getByTestId(`wiki-history-row-${SNAPSHOT_OLDER.stamp}`).click();
    const detail = page.getByTestId("wiki-history-detail");
    await expect(page.getByTestId("wiki-history-no-current")).toBeVisible();
    await expect(detail).toContainText("Older body line.");
    await expect(detail).not.toContainText("Another heading");
    await expect(page.getByTestId("wiki-history-restore-button")).toBeEnabled();

    await page.route(
      (url) => url.pathname.endsWith(`/history/${SNAPSHOT_OLDER.stamp}`),
      (route) => route.fulfill({ json: { slug: SLUG, snapshot: { ...SNAPSHOT_OLDER, body: "", meta: { _snapshot_ts: SNAPSHOT_OLDER.ts } } } }),
    );
    await page.getByTestId("wiki-history-back-button").click();
    await page.getByTestId(`wiki-history-row-${SNAPSHOT_OLDER.stamp}`).click();
    await expect(page.getByTestId("wiki-history-no-current")).toBeVisible();
    await expect(detail).not.toContainText("No content changes");
  });

  test("the text from before a restore can no longer be saved over it", async ({ page }) => {
    const state: WikiState = { livePageBody: `${ORIGINAL_BODY}\n- [ ] old task\n`, restoreCalls: 0 };
    await mockAllApis(page);
    await setupRoutes(page, state);
    const saves: unknown[] = [];
    const held: Route[] = [];
    await page.route(
      (url) => url.pathname === "/api/wiki",
      async (route) => {
        if (state.restoreCalls === 0) {
          await route.fallback();
          return;
        }
        const body: unknown = route.request().method() === "POST" ? route.request().postDataJSON() : null;
        if (hasAction(body, "save")) saves.push(body);
        if (hasAction(body, "page")) held.push(route);
        else await route.fallback();
      },
    );

    await page.goto(`/wiki/pages/${SLUG}`);
    await page.getByTestId("wiki-page-tab-history").click();
    await page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`).click();
    await page.getByTestId("wiki-history-restore-button").click();
    await page.getByTestId("wiki-history-restore-confirm-action").click();
    await expect.poll(() => held.length).toBe(1);

    const oldTask = page.locator(".wiki-content input.md-task");
    await oldTask.click();
    await expect(oldTask).not.toBeChecked();
    await Promise.all(held.splice(0).map((route) => route.fallback()));
    await expect(page.getByRole("heading", { name: "Restored heading" })).toBeVisible();
    expect(saves).toEqual([]);
  });

  test("a version saved while the page is open is listed", async ({ page }) => {
    await mockAllApis(page);
    await setupRoutes(page, { livePageBody: `${ORIGINAL_BODY}\n- [ ] task\n`, restoreCalls: 0 });
    const listed: object[] = [SNAPSHOT_OLDER];
    const heldSaves: Route[] = [];
    const finishSave = async (): Promise<void> => {
      listed.unshift(SNAPSHOT_NEWER);
      await heldSaves.shift()?.fulfill({ json: { data: { content: "" } } });
    };
    await page.route(
      (url) => url.pathname === `/api/wiki/pages/${SLUG}/history`,
      (route) => route.fulfill({ json: { slug: SLUG, snapshots: listed } }),
    );
    await page.route(
      (url) => url.pathname === "/api/wiki",
      async (route) => {
        const body: unknown = route.request().method() === "POST" ? route.request().postDataJSON() : null;
        if (hasAction(body, "save")) heldSaves.push(route);
        else await route.fallback();
      },
    );
    const older = page.getByTestId(`wiki-history-row-${SNAPSHOT_OLDER.stamp}`);
    const newer = page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`);

    await page.goto(`/wiki/pages/${SLUG}`);
    await page.locator(".wiki-content input.md-task").click();
    await page.getByTestId("wiki-page-tab-history").click();
    await expect(older).toBeVisible();
    await expect(newer).toHaveCount(0);
    await expect.poll(() => heldSaves.length).toBe(1);
    await finishSave();
    await expect(newer).toBeVisible();
  });

  test("a save of a similar page the server answered with does not reload the list", async ({ page }) => {
    await mockAllApis(page);
    await setupRoutes(page, { livePageBody: "", restoreCalls: 0 });
    const lists = await holdLists(page, SLUG);
    const similar = { action: "page", title: "Notes", pageName: "history-demo-notes", pageExists: true, content: "# Notes\n\n- [ ] task\n" };
    const heldSaves: Route[] = [];
    await page.route(
      (url) => url.pathname === "/api/wiki",
      async (route) => {
        const body: unknown = route.request().method() === "POST" ? route.request().postDataJSON() : null;
        if (hasAction(body, "save")) heldSaves.push(route);
        else await route.fulfill({ json: { data: similar } });
      },
    );

    await page.goto(`/wiki/pages/${SLUG}`);
    await page.locator(".wiki-content input.md-task").click();
    await page.getByTestId("wiki-page-tab-history").click();
    await lists.answer([SNAPSHOT_OLDER]);
    await expect.poll(() => heldSaves.length).toBe(1);
    const saveParsed = parsedCount(page, "/api/wiki");
    const before = await saveParsed();
    await heldSaves.shift()?.fulfill({ json: { data: { content: "" } } });
    await expect.poll(saveParsed).toBeGreaterThan(before);
    // A request made by the save would take this answer, and the one from this opening would still be waiting.
    await page.getByTestId("wiki-page-tab-content").click();
    await page.getByTestId("wiki-page-tab-history").click();
    await lists.answer([SNAPSHOT_NEWER]);
    await expect(page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`)).toBeVisible();
  });

  test("a version saved elsewhere is listed when the tab is opened again", async ({ page }) => {
    await mockAllApis(page);
    await setupRoutes(page, { livePageBody: ORIGINAL_BODY, restoreCalls: 0 });
    const listed: object[] = [SNAPSHOT_OLDER];
    await page.route(
      (url) => url.pathname === `/api/wiki/pages/${SLUG}/history`,
      (route) => route.fulfill({ json: { slug: SLUG, snapshots: listed } }),
    );
    await page.goto(`/wiki/pages/${SLUG}`);
    await page.getByTestId("wiki-page-tab-history").click();
    await expect(page.getByTestId(`wiki-history-row-${SNAPSHOT_OLDER.stamp}`)).toBeVisible();
    await page.getByTestId("wiki-page-tab-content").click();
    listed.unshift(SNAPSHOT_NEWER);
    await page.getByTestId("wiki-page-tab-history").click();
    await expect(page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`)).toBeVisible();
  });

  test("an opened version stays open while the list is loaded again", async ({ page }) => {
    await mockAllApis(page);
    await setupRoutes(page, { livePageBody: ORIGINAL_BODY, restoreCalls: 0 });
    const lists = await holdLists(page, SLUG);
    await page.goto(`/wiki/pages/${SLUG}`);
    await page.getByTestId("wiki-page-tab-history").click();
    await lists.answer([SNAPSHOT_NEWER]);
    await page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`).click();
    await page.getByTestId("wiki-history-compare-previous").click();
    await expect(page.getByTestId("wiki-history-diff-line-del")).toHaveCount(0);
    await page.getByTestId("wiki-page-tab-content").click();
    await page.getByTestId("wiki-page-tab-history").click();
    await lists.answer([SNAPSHOT_NEWER, SNAPSHOT_OLDER]);
    await expect(page.getByTestId("wiki-history-diff-line-del").first()).toContainText("Older heading");
  });

  test("a restore completes although the list fails to load meanwhile", async ({ page }) => {
    const state: WikiState = { livePageBody: ORIGINAL_BODY, restoreCalls: 0 };
    await mockAllApis(page);
    await setupRoutes(page, state);
    const lists = await holdLists(page, SLUG);
    const heldRestores: Route[] = [];
    await page.route(
      (url) => url.pathname.endsWith("/restore"),
      (route) => {
        heldRestores.push(route);
      },
    );
    await page.goto(`/wiki/pages/${SLUG}`);
    await page.getByTestId("wiki-page-tab-history").click();
    await lists.answer([SNAPSHOT_NEWER]);
    await page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`).click();
    await page.getByTestId("wiki-page-tab-content").click();
    await page.getByTestId("wiki-page-tab-history").click();
    await page.getByTestId("wiki-history-restore-button").click();
    await page.getByTestId("wiki-history-restore-confirm-action").click();
    await expect.poll(() => heldRestores.length).toBe(1);
    await lists.fail();
    await heldRestores[0]?.fallback();
    await expect(page.getByTestId("wiki-history-restore-toast")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Restored heading" })).toBeVisible();
  });

  test("a list that failed to load keeps its error until the next answer", async ({ page }) => {
    await mockAllApis(page);
    await setupRoutes(page, { livePageBody: ORIGINAL_BODY, restoreCalls: 0 });
    const lists = await holdLists(page, SLUG);
    await page.goto(`/wiki/pages/${SLUG}`);
    await page.getByTestId("wiki-page-tab-history").click();
    await lists.fail();
    await expect(page.getByTestId("wiki-history-fetch-error")).toBeVisible();
    await page.getByTestId("wiki-page-tab-content").click();
    await page.getByTestId("wiki-page-tab-history").click();
    await lists.requested();
    await expect(page.getByTestId("wiki-history-fetch-error")).toBeVisible();
    await lists.answer([SNAPSHOT_NEWER]);
    await expect(page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`)).toBeVisible();
  });

  test("a list that arrives late is not shown under the next page", async ({ page }) => {
    await mockAllApis(page);
    await setupRoutes(page, { livePageBody: RESTORED_BODY, restoreCalls: 0 });
    const lists = await holdLists(page, SLUG);
    const nextLists = await holdLists(page, "another-page");
    await page.goto(`/wiki/pages/${SLUG}`);
    await page.getByTestId("wiki-page-tab-history").click();
    await lists.requested();
    await page.getByTestId("wiki-page-tab-content").click();
    await page.locator(".wiki-content .wiki-link").click();
    await page.waitForURL("**/wiki/pages/another-page");
    await lists.answer([SNAPSHOT_NEWER]);
    await page.getByTestId("wiki-page-tab-history").click();
    await nextLists.requested();
    await expect(page.getByTestId("wiki-history-tab")).toContainText("Loading");
    await nextLists.answer([]);
    await expect(page.getByTestId("wiki-history-empty")).toBeVisible();
  });

  test("restore-success toast does NOT bleed onto a different page (#946 iter-1)", async ({ page }) => {
    // Codex iter-1 #946: the toast lives in View.vue with a 4 s
    // timer. If the user navigates before the timer fires the
    // toast must be cleared so it doesn't appear pinned to a
    // different page that wasn't restored.
    const state: WikiState = { livePageBody: ORIGINAL_BODY, restoreCalls: 0 };
    await mockAllApis(page);
    await setupRoutes(page, state);
    await page.route(
      (url) => url.pathname === "/api/wiki/pages/another-page/history",
      (route) => route.fulfill({ json: { slug: "another-page", snapshots: [] } }),
    );
    // /api/wiki must answer for both slugs the test visits.
    await page.unroute((url) => url.pathname === "/api/wiki");
    await page.route(
      (url) => url.pathname === "/api/wiki",
      (route) => {
        const req = route.request();
        if (req.method() !== "GET" && req.method() !== "POST") return route.fallback();
        const url = new URL(req.url());
        const slug = req.method() === "GET" ? url.searchParams.get("slug") : ((req.postDataJSON() ?? {}) as { pageName?: string }).pageName;
        if (slug === "another-page") {
          return route.fulfill({
            json: {
              data: {
                action: "page",
                title: "Another Page",
                pageName: "another-page",
                pageExists: true,
                content: "# Another\n\nNothing special.\n",
              },
            },
          });
        }
        return route.fulfill({
          json: {
            data: {
              action: "page",
              title: "History Demo",
              pageName: SLUG,
              pageExists: true,
              content: state.livePageBody,
            },
          },
        });
      },
    );

    await page.goto(`/wiki/pages/${SLUG}`);
    await page.getByTestId("wiki-page-tab-history").click();
    await page.getByTestId(`wiki-history-row-${SNAPSHOT_NEWER.stamp}`).click();
    await page.getByTestId("wiki-history-restore-button").click();
    await page.getByTestId("wiki-history-restore-confirm-action").click();

    // Toast is up.
    await expect(page.getByTestId("wiki-history-restore-toast")).toBeVisible();

    // Trigger an in-app SPA navigation by clicking the wiki link
    // in the restored body (the slug-change watcher fires on
    // `currentSlugReactive` change, so we MUST keep the same Vue
    // app instance — `page.goto` would full-reload and the watcher
    // would never see a transition). Codex iter-2 #946.
    await page.getByText("another-page").first().click();
    await page.waitForURL("**/wiki/pages/another-page");

    // Toast must be gone — the slug-change watcher cleared it.
    await expect(page.getByTestId("wiki-history-restore-toast")).toHaveCount(0);
  });

  test("empty-history slug shows the empty-state copy", async ({ page }) => {
    await mockAllApis(page);

    // Override: list endpoint returns empty.
    await page.route(
      (url) => url.pathname === "/api/wiki/pages/empty-page/history",
      (route) => route.fulfill({ json: { slug: "empty-page", snapshots: [] } }),
    );
    await page.route(
      (url) => url.pathname === "/api/wiki",
      (route) =>
        route.fulfill({
          json: {
            data: {
              action: "page",
              title: "Empty Page",
              pageName: "empty-page",
              pageExists: true,
              content: "# Empty Page\n\nNothing edited yet.\n",
            },
          },
        }),
    );

    await page.goto("/wiki/pages/empty-page");
    await page.getByTestId("wiki-page-tab-history").click();
    await expect(page.getByTestId("wiki-history-empty")).toBeVisible();
  });
});
