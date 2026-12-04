// The first-run welcome (#1037 A-1): shown once per workspace until settings say welcomeShown, and from
// the ? menu. Playwright marks the browser as automated, which keeps the welcome from opening by itself
// in every other spec; these tests clear that mark where they need the first-run path.

import { test, expect, type Page } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

async function asAPerson(page: Page): Promise<void> {
  await page.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
}

test.describe("welcome", () => {
  test("opens once for a fresh workspace, lists the roles, and saves welcomeShown on close", async ({ page }) => {
    await mockAllApis(page);
    await asAPerson(page);
    const saved: unknown[] = [];
    const gate: { saved: () => void } = { saved: () => undefined };
    const savedOnce = new Promise<void>((resolve) => (gate.saved = resolve));
    await page.route(
      (url) => url.pathname === "/api/config/settings",
      async (route) => {
        saved.push(route.request().postDataJSON());
        gate.saved();
        await route.fulfill({ json: { settings: { extraAllowedTools: [], welcomeShown: true }, mcp: { servers: [] } } });
      },
    );
    await page.goto("/chat");
    const modal = page.getByTestId("welcome-modal");
    await expect(modal).toBeVisible();
    await expect(page.getByTestId("welcome-roles")).toContainText("Office");
    await expect(page.getByTestId("welcome-roles")).toContainText("Documents, spreadsheets, presentations and slideshows.");
    await expect(page.getByTestId("welcome-queries").locator("button")).not.toHaveCount(0);
    await page.getByTestId("welcome-start").click();
    await expect(modal).toHaveCount(0);
    // The dialog closes before the save is sent; wait for the request itself.
    await savedOnce;
    expect(saved).toEqual([{ welcomeShown: true }]);
  });

  test("does not open once settings say welcomeShown", async ({ page }) => {
    await mockAllApis(page);
    await asAPerson(page);
    await page.route(
      (url) => url.pathname === "/api/config",
      (route) => route.fulfill({ json: { settings: { extraAllowedTools: [], welcomeShown: true }, mcp: { servers: [] } } }),
    );
    await page.goto("/chat");
    await expect(page.getByTestId("help-btn")).toBeVisible();
    await expect(page.getByTestId("welcome-modal")).toHaveCount(0);
  });

  test("opens again from the ? menu, by keyboard too, and closes on Escape with focus back", async ({ page }) => {
    await mockAllApis(page);
    await page.goto("/chat");
    await expect(page.getByTestId("welcome-modal")).toHaveCount(0);
    await page.getByTestId("help-btn").click();
    await expect(page.getByTestId("help-menu-welcome")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId("help-menu-pages")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("welcome-modal")).toBeVisible();
    await expect(page.getByTestId("welcome-start")).toBeFocused();
    // Tab stays inside the dialog, both ways round.
    const buttons = page.getByTestId("welcome-modal").locator("button");
    await buttons.last().focus();
    await page.keyboard.press("Tab");
    await expect(buttons.first()).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(buttons.last()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("welcome-modal")).toHaveCount(0);
    await expect(page.getByTestId("help-btn")).toBeFocused();
  });
});

test.describe("welcome — try asking", () => {
  test("a starter question closes the welcome and asks it", async ({ page }) => {
    await mockAllApis(page);
    await page.goto("/chat");
    await page.getByTestId("help-btn").click();
    await page.getByTestId("help-menu-welcome").click();
    const first = page.getByTestId("welcome-queries").locator("button").first();
    const question = (await first.innerText()).trim();
    const agentPost = page.waitForRequest((request) => request.url().endsWith("/api/agent") && request.method() === "POST");
    await first.click();
    expect((await agentPost).postDataJSON().message).toBe(question);
    await expect(page.getByTestId("welcome-modal")).toHaveCount(0);
  });

  test("off the chat page, a starter question opens a chat and asks it there", async ({ page }) => {
    await mockAllApis(page);
    await page.goto("/files");
    await page.getByTestId("help-btn").click();
    await page.getByTestId("help-menu-welcome").click();
    const first = page.getByTestId("welcome-queries").locator("button").first();
    const question = (await first.innerText()).trim();
    const agentPost = page.waitForRequest((request) => request.url().endsWith("/api/agent") && request.method() === "POST");
    await first.click();
    expect((await agentPost).postDataJSON().message).toBe(question);
    await expect(page).toHaveURL(/\/chat/);
  });
});

test.describe("welcome — sample data", () => {
  test("adds the sample data and says where it is, or that it is already there", async ({ page }) => {
    await mockAllApis(page);
    const answers = [
      { created: ["data/wiki/pages/welcome-to-mulmoclaude.md"], skipped: [] },
      { created: ["artifacts/documents/welcome-sample.md"], skipped: ["data/wiki/pages/welcome-to-mulmoclaude.md", "data/wiki/index.md"] },
      { created: [], skipped: ["data/wiki/pages/welcome-to-mulmoclaude.md"] },
    ];
    const posts = { count: 0 };
    await page.route(
      (url) => url.pathname === "/api/welcome/demo",
      (route) => route.fulfill({ json: answers[Math.min(posts.count++, answers.length - 1)] }),
    );
    await page.goto("/chat");
    await page.getByTestId("help-btn").click();
    await page.getByTestId("help-menu-welcome").click();
    await page.getByTestId("welcome-demo").click();
    await expect(page.getByTestId("welcome-demo-result")).toContainText("Sample todos");
    await page.getByTestId("welcome-demo").click();
    await expect(page.getByTestId("welcome-demo-result")).toHaveText("Added 1 sample files; 2 were already there and were left as they are.");
    await page.getByTestId("welcome-demo").click();
    await expect(page.getByTestId("welcome-demo-result")).toHaveText("The sample data is already there.");
    expect(posts.count).toBe(3);
  });

  test("shows the server's error when the sample data cannot be added", async ({ page }) => {
    await mockAllApis(page);
    await page.route(
      (url) => url.pathname === "/api/welcome/demo",
      (route) => route.fulfill({ status: 500, json: { error: "demo data could not be added: disk full" } }),
    );
    await page.goto("/chat");
    await page.getByTestId("help-btn").click();
    await page.getByTestId("help-menu-welcome").click();
    await page.getByTestId("welcome-demo").click();
    await expect(page.getByTestId("welcome-demo-error")).toContainText("disk full");
  });
});
