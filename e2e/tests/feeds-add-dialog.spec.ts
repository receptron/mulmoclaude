import { test, expect, type Page } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

async function openAddFeed(page: Page): Promise<void> {
  await mockAllApis(page);
  await page.route(
    (url) => url.pathname === "/api/feeds",
    (route) => route.fulfill({ json: { feeds: [] } }),
  );
  await page.goto("/feeds");
  await page.getByTestId("feeds-add").click();
  await expect(page.getByRole("dialog", { name: "Add a feed" })).toHaveAttribute("aria-modal", "true");
}

test.describe("the Add feed dialog", () => {
  for (const place of ["feeds-add-url", "feeds-add-cancel", "feeds-add-submit"]) {
    test(`closes on Escape from ${place}`, async ({ page }) => {
      await openAddFeed(page);
      await page.getByTestId("feeds-add-url").fill("https://example.com/feed.xml");
      await page.getByTestId(place).press("Escape");
      await expect(page.getByTestId("feeds-add-modal")).toHaveCount(0);
      await expect(page).toHaveURL(/\/feeds$/);
    });
  }

  test("closes on Escape after a click on its text", async ({ page }) => {
    await openAddFeed(page);
    await page.getByTestId("feeds-add-modal").getByRole("heading").click();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("feeds-add-modal")).toHaveCount(0);
  });
});
