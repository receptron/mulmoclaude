// A task checkbox saves only to the page whose text is on screen, whatever
// order navigation and responses come in.

import { test, expect, type Page, type Route } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

const ALPHA = "# Alpha\n\n[[beta]]\n\n- [ ] alpha task\n";
const BETA = "# Beta\n\n- [ ] beta task\n";
const TEXT_BY_SLUG = new Map([
  ["alpha", ALPHA],
  ["beta", BETA],
]);
const SERVER_ERROR = 500;

interface WikiPost {
  action: string;
  pageName?: string;
  content?: string;
}

interface WikiMock {
  saves: WikiPost[];
  /** Answers the page loads of `beta` held so far. */
  answerBeta: (answer: (route: Route) => Promise<void>) => Promise<void>;
  /** Answers the reloads (GET) held so far. */
  answerReloads: () => Promise<void>;
}

const pageJson = (slug: string) => ({
  json: { data: { action: "page", title: slug, pageName: slug, pageExists: true, content: TEXT_BY_SLUG.get(slug) ?? "" } },
});

const isWikiPost = (value: unknown): value is WikiPost => typeof value === "object" && value !== null && "action" in value;

async function openAlpha(page: Page, saveStatus = 200): Promise<WikiMock> {
  const saves: WikiPost[] = [];
  const heldBeta: Route[] = [];
  const heldReloads: Route[] = [];

  const answerPost = async (route: Route, body: WikiPost): Promise<void> => {
    if (body.action === "save") {
      saves.push(body);
      await route.fulfill({ status: saveStatus, json: saveStatus === 200 ? { data: {} } : { error: "disk full" } });
    } else if (body.action === "page" && body.pageName === "beta") {
      heldBeta.push(route);
    } else {
      await route.fulfill(pageJson(body.pageName ?? "alpha"));
    }
  };

  await mockAllApis(page);
  await page.route(
    (url) => url.pathname === "/api/wiki",
    async (route) => {
      const body: unknown = route.request().method() === "POST" ? route.request().postDataJSON() : null;
      if (isWikiPost(body)) await answerPost(route, body);
      else heldReloads.push(route);
    },
  );

  await page.goto("/wiki/pages/alpha");
  await expect(page.getByText("alpha task")).toBeVisible();
  return {
    saves,
    answerBeta: async (answer) => {
      await expect.poll(() => heldBeta.length).toBeGreaterThan(0);
      await Promise.all(heldBeta.splice(0).map(answer));
    },
    answerReloads: async () => {
      await expect.poll(() => heldReloads.length).toBeGreaterThan(0);
      await Promise.all(
        heldReloads.splice(0).map((route) => route.fulfill(pageJson(new URL(route.request().url()).searchParams.get("slug") ?? "")).catch(() => undefined)),
      );
    },
  };
}

async function openBeta(page: Page): Promise<void> {
  await page.locator(".wiki-content .wiki-link").click();
  await page.waitForURL("**/wiki/pages/beta");
}

const taskOf = (page: Page) => page.locator(".wiki-content input.md-task");

test("saves the page on screen", async ({ page }) => {
  const wiki = await openAlpha(page);
  await taskOf(page).click();
  await expect.poll(() => wiki.saves).toEqual([{ action: "save", pageName: "alpha", content: ALPHA.replace("[ ]", "[x]") }]);
});

test("refuses a click while the next page is loading, then saves that page's own text", async ({ page }) => {
  const wiki = await openAlpha(page);
  await openBeta(page);
  await taskOf(page).click();
  await expect(taskOf(page)).not.toBeChecked();

  await wiki.answerBeta((route) => route.fulfill(pageJson("beta")));
  await expect(page.getByText("beta task")).toBeVisible();
  await taskOf(page).click();
  await expect.poll(() => wiki.saves).toEqual([{ action: "save", pageName: "beta", content: BETA.replace("[ ]", "[x]") }]);
});

test("refuses a click after the next page failed to load", async ({ page }) => {
  const wiki = await openAlpha(page);
  await openBeta(page);
  await wiki.answerBeta((route) => route.fulfill({ status: SERVER_ERROR, json: { error: "unavailable" } }));
  await expect(page.getByText("unavailable")).toBeVisible();
  await taskOf(page).click();
  await expect(taskOf(page)).not.toBeChecked();
  expect(wiki.saves).toEqual([]);
});

test("ignores the reload of a failed save once another page is open", async ({ page }) => {
  const wiki = await openAlpha(page, SERVER_ERROR);
  await taskOf(page).click();
  await expect(page.getByText("disk full")).toBeVisible();
  await openBeta(page);
  await wiki.answerBeta((route) => route.fulfill(pageJson("beta")));
  await expect(page.getByText("beta task")).toBeVisible();

  const reload = page.waitForResponse((response) => response.url().includes("slug=alpha"));
  await wiki.answerReloads();
  await (await reload).finished();
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await expect(page.getByText("beta task")).toBeVisible();
  await expect(page.getByText("alpha task")).toHaveCount(0);
});
