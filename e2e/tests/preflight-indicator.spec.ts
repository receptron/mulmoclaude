// The top bar's setup check (#1037 A-6): a green check when nothing is missing; otherwise the worst
// level's mark, and on click each check's line and a way to Settings.

import { test, expect } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

test.describe("preflight indicator", () => {
  test("shows ok when the server reports nothing", async ({ page }) => {
    await mockAllApis(page);
    await page.goto("/chat");
    await expect(page.getByTestId("preflight-btn")).toHaveAttribute("data-level", "ok");
  });

  test("shows the worst level and lists each check, with a way to Settings", async ({ page }) => {
    await mockAllApis(page);
    await page.route(
      (url) => url.pathname === "/api/preflight",
      (route) =>
        route.fulfill({
          json: {
            checks: [
              { id: "workspace", level: "ok", items: [] },
              { id: "mcp", level: "warn", items: ["github", "notion"] },
              { id: "gemini", level: "warn", items: [] },
            ],
          },
        }),
    );
    await page.goto("/chat");
    const button = page.getByTestId("preflight-btn");
    await expect(button).toHaveAttribute("data-level", "warn");
    await button.click();
    await expect(page.getByTestId("preflight-check-mcp")).toContainText("github, notion");
    await page.getByTestId("preflight-open-settings").click();
    await expect(page.getByTestId("settings-modal")).toBeVisible();
  });

  test("closes on Escape and on a click outside", async ({ page }) => {
    await mockAllApis(page);
    await page.goto("/chat");
    const button = page.getByTestId("preflight-btn");
    await button.click();
    await expect(page.getByTestId("preflight-popup")).toBeVisible();
    await expect(button).toHaveAttribute("aria-controls", "preflight-popup");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("preflight-popup")).toHaveCount(0);
    await button.click();
    await expect(page.getByTestId("preflight-popup")).toBeVisible();
    await page.mouse.click(700, 500);
    await expect(page.getByTestId("preflight-popup")).toHaveCount(0);
  });

  test("stays hidden when the check cannot be read", async ({ page }) => {
    await mockAllApis(page);
    await page.route(
      (url) => url.pathname === "/api/preflight",
      (route) => route.fulfill({ status: 500, json: { error: "boom" } }),
    );
    await page.goto("/chat");
    await expect(page.getByTestId("help-btn")).toBeVisible();
    await expect(page.getByTestId("preflight-btn")).toHaveCount(0);
  });
});
