// A task checkbox saves only to the page whose text is on screen, whatever
// order navigation and responses come in.

import { test, expect, type Page, type Route } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

const SUCCESS = 200;
const CONFLICT = 409;
const SERVER_ERROR = 500;
const OLD_ALPHA = "# Alpha\n\n[[beta]]\n\n- [ ] alpha task\n";
const NEW_ALPHA = "# Alpha\n\n[[beta]]\n\n- [ ] newer alpha task\n";
const BETA = "# Beta\n\n- [ ] beta task\n";
type Held = "load" | "reload" | "save";
const checked = (text: string): string => text.replace("[ ]", "[x]");

interface WikiRequest {
  action: string;
  pageName: string;
  content?: string;
  baseContent?: string;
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

  /** Holds the answers to a kind of request for a page until released. */
  hold(kind: Held, pageName: string): void {
    this.held.set(`${kind} ${pageName}`, []);
  }

  waiting(kind: Held, pageName: string): number {
    return this.held.get(`${kind} ${pageName}`)?.length ?? 0;
  }

  release(kind: Held, pageName: string): void {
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
    await this.waitForRelease(isReload ? "reload" : "load", body.pageName);
    if (this.pageStatus !== SUCCESS) return route.fulfill({ status: this.pageStatus, json: { error: "page unavailable" } });
    const data = { action: "page", title: pageName, pageName, pageExists: true, content };
    return route.fulfill({ json: { data } });
  }

  private async waitForRelease(kind: Held, pageName: string): Promise<void> {
    const waiting = this.held.get(`${kind} ${pageName}`);
    if (waiting) await new Promise<void>((resolve) => waiting.push(resolve));
  }

  private async answerSave(route: Route, body: WikiRequest): Promise<void> {
    this.saves.push(body);
    await this.waitForRelease("save", body.pageName);
    if (this.saveStatus !== SUCCESS) return route.fulfill({ status: this.saveStatus, json: { error: "disk full" } });
    const fileText = this.texts.get(body.pageName);
    if (body.baseContent !== fileText) return route.fulfill({ status: CONFLICT, json: { error: "page changed" } });
    const content = body.content ?? "";
    this.texts.set(body.pageName, content);
    return route.fulfill({ json: { data: { content } } });
  }
}

/** The save that checking the only task of `text` should send. */
const checkedSave = (pageName: string, text: string): WikiRequest => ({ action: "save", pageName, content: checked(text), baseContent: text });
const taskOf = (page: Page) => page.locator(".wiki-content input.md-task");

async function serveWiki(page: Page): Promise<WikiServer> {
  const wiki = new WikiServer();
  await page.route(
    (url) => url.pathname === "/api/wiki",
    (route) => wiki.answer(route),
  );
  return wiki;
}

async function openAlpha(page: Page, address = "alpha"): Promise<WikiServer> {
  await mockAllApis(page);
  const wiki = await serveWiki(page);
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
  await expect.poll(() => wiki.saves).toEqual([checkedSave("alpha", OLD_ALPHA)]);
});

test("saves to the file that was read when the address names it only roughly", async ({ page }) => {
  const wiki = await openAlpha(page, "alph");
  await taskOf(page).click();
  await expect.poll(() => wiki.saves).toEqual([checkedSave("alpha", OLD_ALPHA)]);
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
  await expect.poll(() => wiki.saves).toEqual([checkedSave("beta", BETA)]);
});

test("refuses a click after the next page failed to load, until a page is loaded again", async ({ page }) => {
  const wiki = await openAlpha(page);
  wiki.pageStatus = SERVER_ERROR;
  await followLinkToBeta(page);
  await expect(page.getByText("page unavailable")).toBeVisible();
  await taskOf(page).click();
  await expect(taskOf(page)).not.toBeChecked();

  wiki.pageStatus = SUCCESS;
  wiki.texts.set("alpha", NEW_ALPHA);
  await page.goBack();
  await expect(page.getByText("newer alpha task")).toBeVisible();
  await taskOf(page).click();
  await expect.poll(() => wiki.saves).toEqual([checkedSave("alpha", NEW_ALPHA)]);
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
  await expect.poll(() => wiki.saves).toEqual([checkedSave("alpha", OLD_ALPHA), checkedSave("beta", BETA)]);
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
  await expect.poll(() => wiki.saves.at(-1)).toEqual(checkedSave("alpha", NEW_ALPHA));
});

test("does not send a waiting save after the wiki has been left", async ({ page }) => {
  const wiki = await openAlpha(page);
  wiki.hold("save", "alpha");
  await taskOf(page).click();
  await expect(taskOf(page)).toBeChecked();
  await taskOf(page).click();
  await expect(taskOf(page)).not.toBeChecked();
  await expect.poll(() => wiki.waiting("save", "alpha")).toBe(1);

  await page.getByTestId("plugin-launcher-files").click();
  await page.waitForURL("**/files**");
  await expect(taskOf(page)).toHaveCount(0);
  const answered = page.waitForEvent("requestfinished", (request) => request.method() === "POST" && request.url().endsWith("/api/wiki"));
  wiki.release("save", "alpha");
  await answered;

  wiki.texts.set("alpha", NEW_ALPHA);
  await page.goBack();
  await expect(page.getByText("newer alpha task")).toBeVisible();
  await taskOf(page).click();
  await expect.poll(() => wiki.saves).toEqual([checkedSave("alpha", OLD_ALPHA), checkedSave("alpha", NEW_ALPHA)]);
});

test("a page shown in an old chat takes clicks once its current text has been read", async ({ page }) => {
  const session = { id: "old-chat", title: "Old chat", roleId: "general", startedAt: "2026-04-22T10:00:00Z", updatedAt: "2026-04-22T10:05:00Z" };
  await mockAllApis(page, { sessions: [session] });
  const wiki = await serveWiki(page);
  const data = { action: "page", title: "alpha", pageName: "alpha", pageExists: true, content: OLD_ALPHA };
  await page.route(
    (url) => url.pathname === `/api/sessions/${session.id}`,
    (route) =>
      route.fulfill({
        json: [
          { type: "session_meta", roleId: session.roleId, sessionId: session.id },
          { type: "text", source: "user", message: "Show alpha" },
          { type: "tool_result", source: "tool", result: { uuid: "alpha-result", toolName: "manageWiki", title: "alpha", message: "Showing page", data } },
        ],
      }),
  );
  wiki.texts.set("alpha", NEW_ALPHA);
  wiki.hold("reload", "alpha");

  await page.goto(`/chat/${session.id}`);
  await page.getByText("Wiki: alpha").click();
  await expect(taskOf(page)).toBeVisible();
  await expect.poll(() => wiki.waiting("reload", "alpha")).toBeGreaterThan(0);
  await taskOf(page).click();
  await expect(taskOf(page)).not.toBeChecked();

  wiki.release("reload", "alpha");
  await expect(page.locator(".wiki-content").getByText("newer alpha task")).toBeVisible();
  await taskOf(page).click();
  await expect.poll(() => wiki.saves).toEqual([checkedSave("alpha", NEW_ALPHA)]);
});

test("does not overwrite a page that has changed since it was read, and shows its new text", async ({ page }) => {
  const wiki = await openAlpha(page);
  wiki.texts.set("alpha", NEW_ALPHA);
  await taskOf(page).click();
  await expect(page.getByText("page changed")).toBeVisible();
  await expect(page.getByText("newer alpha task")).toBeVisible();
  expect(wiki.texts.get("alpha")).toBe(NEW_ALPHA);
  await taskOf(page).click();
  await expect.poll(() => wiki.texts.get("alpha")).toBe(checked(NEW_ALPHA));
});

test("saves two clicks in a row, the second on top of the first", async ({ page }) => {
  const wiki = await openAlpha(page);
  wiki.hold("save", "alpha");
  await taskOf(page).click();
  await expect(taskOf(page)).toBeChecked();
  await taskOf(page).click();
  await expect(taskOf(page)).not.toBeChecked();
  await expect.poll(() => wiki.waiting("save", "alpha")).toBe(1);
  wiki.release("save", "alpha");
  const second = { action: "save", pageName: "alpha", content: OLD_ALPHA, baseContent: checked(OLD_ALPHA) };
  await expect.poll(() => wiki.saves).toEqual([checkedSave("alpha", OLD_ALPHA), second]);
});
