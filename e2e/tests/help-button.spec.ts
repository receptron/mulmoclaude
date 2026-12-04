// Top-bar "?" button (#1037 A-3): opens the workspace's help index in the Files page, which renders
// the Markdown and follows its links like any other file.

import { test, expect } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

test.describe("help-btn — top bar", () => {
  test("opens config/helps/index.md in the Files page from the ? menu", async ({ page }) => {
    await mockAllApis(page);
    await page.goto("/chat");
    const button = page.getByTestId("help-btn");
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute("aria-label", "Help");
    await button.click();
    await page.getByTestId("help-menu-pages").click();
    await page.waitForURL(/\/files\/config\/helps\/index\.md$/);
  });
});
