// A task checkbox saves only to the page whose text is on screen, whatever
// order navigation and responses come in.

import { test, expect, type Page, type Route } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

const SUCCESS = 200;
const SERVER_ERROR = 500;
const OLD_ALPHA = "# Alpha\n\n[[beta]]\n\n- [ ] alpha task\n";
const NEW_ALPHA = "# Alpha\n\n[[beta]]\n\n- [ ] newer alpha task\n";
const BETA = "# Beta\n\n- [ ] beta task\n";
const checked = (text: string): string => text.replace("[ ]", "[x]");

interface WikiRequest {
  action: string;
  pageName: string;
  content?: string;
}

/** A wiki whose answers can be held back, per kind of request and page. */
class WikiServer {
  readonly saves: WikiRequest[] = [];
  readonly texts = new Map([
    ["alpha", OLD_ALPHA],
    ["beta", BETA],
  ]);
  /** Names the server answers with the file of a similar name. */
  readonly aliases = new Map([["alph", "alpha"]]);
  saveStatus = SUCCESS;
  pageStatus = SUCCESS;
  private readonly held = new Map<string, (() => void)[]>();

  /** Holds the answers to `load` (navigation) or `reload` of a page until released. */
  hold(kind: "load" | "reload", pageName: string): void {
    this.held.set(`${kind} ${pageName}`, []);
  }

  waiting(kind: "load" | "reload", pageName: string): number {
    return this.held.get(`${kind} ${pageName}`)?.length ?? 0;
  }

  release(kind: "load" | "reload", pageName: string): void {
    const waiting = this.held.get(`${kind} ${pageName}`) ?? [];
    this.held.delete(`${kind} ${pageName}`);
    waiting.forEach((resume) => resume());
  }

  async answer(route: Route): Promise<void> {
    const request = route.request();
    const isReload = request.method() === "GET";
    const body: WikiRequest = isReload ? { action: "page", pageName: new URL(request.url()).searchParams.get("slug") ?? "" } : request.postDataJSON();
    if (body.action === "save") return this.answerSave(route, body);

    // The text is read before the wait, as a slow response would have it.
    const pageName = this.aliases.get(body.pageName) ?? body.pageName;
    const content = this.texts.get(pageName) ?? "";
    const waiting = this.held.get(`${isReload ? "reload" : "load"} ${body.pageName}`);
    if (waiting) await new Promise<void>((resolve) => waiting.push(resolve));
    if (this.pageStatus !== SUCCESS) return route.fulfill({ status: this.pageStatus, json: { error: "page unavailable" } });
    const data = { action: "page", title: pageName, pageName, pageExists: true, content };
    return route.fulfill({ json: { data } });
  }

  private async answerSave(route: Route, body: WikiRequest): Promise<void> {
    this.saves.push(body);
    if (this.saveStatus !== SUCCESS) return route.fulfill({ status: this.saveStatus, json: { error: "disk full" } });
    return route.fulfill({ json: { data: {} } });
  }
}

const save = (pageName: string, content: string): WikiRequest => ({ action: "save", pageName, content });
const taskOf = (page: Page) => page.locator(".wiki-content input.md-task");

async function openAlpha(page: Page, address = "alpha"): Promise<WikiServer> {
  const wiki = new WikiServer();
  await mockAllApis(page);
  await page.route(
    (url) => url.pathname === "/api/wiki",
    (route) => wiki.answer(route),
  );
  await page.goto(`/wiki/pages/${address}`);
  await expect(page.getByText("alpha task")).toBeVisible();
  return wiki;
}

async function followLinkToBeta(page: Page): Promise<void> {
  await page.locator(".wiki-content .wiki-link").click();
  await page.waitForURL("**/wiki/pages/beta");
}

test("saves the page on screen", async ({ page }) => {
  const wiki = await openAlpha(page);
  await taskOf(page).click();
  await expect.poll(() => wiki.saves).toEqual([save("alpha", checked(OLD_ALPHA))]);
});

test("saves to the file that was read when the address names it only roughly", async ({ page }) => {
  const wiki = await openAlpha(page, "alph");
  await taskOf(page).click();
  await expect.poll(() => wiki.saves).toEqual([save("alpha", checked(OLD_ALPHA))]);
});

test("refuses a click while the next page is loading, then saves that page's own text", async ({ page }) => {
  const wiki = await openAlpha(page);
  wiki.hold("load", "beta");
  await followLinkToBeta(page);
  await taskOf(page).click();
  await expect(taskOf(page)).not.toBeChecked();

  wiki.release("load", "beta");
  await expect(page.getByText("beta task")).toBeVisible();
  await taskOf(page).click();
  await expect.poll(() => wiki.saves).toEqual([save("beta", checked(BETA))]);
});

test("refuses a click after the next page failed to load, until a page is loaded again", async ({ page }) => {
  const wiki = await openAlpha(page);
  wiki.pageStatus = SERVER_ERROR;
  await followLinkToBeta(page);
  await expect(page.getByText("page unavailable")).toBeVisible();
  await taskOf(page).click();
  await expect(taskOf(page)).not.toBeChecked();

  wiki.pageStatus = SUCCESS;
  await page.goBack();
  await expect(page.getByText("page unavailable")).toHaveCount(0);
  await expect(async () => {
    await taskOf(page).click();
    await expect(taskOf(page)).toBeChecked({ timeout: 100 });
  }).toPass();
  await expect.poll(() => wiki.saves).toEqual([save("alpha", checked(OLD_ALPHA))]);
});

test("saves the next page while the reload of a failed save is still on its way", async ({ page }) => {
  const wiki = await openAlpha(page);
  wiki.saveStatus = SERVER_ERROR;
  wiki.hold("reload", "alpha");
  await taskOf(page).click();
  await expect.poll(() => wiki.waiting("reload", "alpha")).toBe(1);

  wiki.saveStatus = SUCCESS;
  await followLinkToBeta(page);
  await expect(page.getByText("beta task")).toBeVisible();
  await taskOf(page).click();
  await expect.poll(() => wiki.saves).toEqual([save("alpha", checked(OLD_ALPHA)), save("beta", checked(BETA))]);
});

test("does not put older text back when a reload is overtaken by a new load of the same page", async ({ page }) => {
  const wiki = await openAlpha(page);
  wiki.saveStatus = SERVER_ERROR;
  wiki.hold("reload", "alpha");
  const abandoned = page.waitForEvent("requestfailed", (request) => request.url().includes("slug=alpha"));
  await taskOf(page).click();
  await expect.poll(() => wiki.waiting("reload", "alpha")).toBe(1);

  wiki.saveStatus = SUCCESS;
  wiki.texts.set("alpha", NEW_ALPHA);
  await followLinkToBeta(page);
  await abandoned;
  await page.goBack();
  await expect(page.getByText("newer alpha task")).toBeVisible();
  await taskOf(page).click();
  await expect.poll(() => wiki.saves.at(-1)).toEqual(save("alpha", checked(NEW_ALPHA)));
});
