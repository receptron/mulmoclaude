// The role list says what each role is for when the user points at it (#1037 A-4): a built-in role's
// line comes from the locale file, a custom role's from its own `description`.

import { test, expect } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

test.describe("role descriptions", () => {
  test("a built-in role's option and the selector carry its description", async ({ page }) => {
    await mockAllApis(page);
    await page.goto("/chat");
    const selector = page.getByTestId("role-selector-btn");
    await expect(selector).toBeVisible();
    await expect(selector).toHaveAttribute("title", /\S/);
    await selector.click();
    await expect(page.getByTestId("role-option-general")).toHaveAttribute(
      "title",
      "Everyday assistant: tasks, scheduling, the wiki, mind maps and general questions.",
    );
    await expect(page.getByTestId("role-option-office")).toHaveAttribute("title", "Documents, spreadsheets, presentations and slideshows.");
    // Screen readers get it too, not only a pointer's hover.
    await expect(page.getByTestId("role-option-office")).toHaveAccessibleDescription("Documents, spreadsheets, presentations and slideshows.");
    // The description is the option's description, not part of its name.
    await expect(page.getByTestId("role-option-office")).toHaveAccessibleName(/Office\s*$/);
    await expect(page.getByTestId("role-option-office")).not.toHaveAccessibleName(/Documents/);
  });
});
