// E2E for the parser a presented document renders through: it has the host's
// syntax colours and link rules, and opening a document leaves the rest of the
// app rendering as before.

import { test, expect, type Page } from "@playwright/test";
import { OTHER_SESSION_ID, mockPresentDocument, openSession, switchToOtherSession } from "../fixtures/present-document";

const DOC_CONTENT = [
  "# Bookmarked document",
  "",
  "Energy $E=mc^2$",
  "",
  "Factorial $n![k](x.png)$",
  "",
  "```js",
  "const answer = 42;",
  "```",
  "",
  "See `artifacts/a/report.pdf`.",
  "",
  "[[amazon:B00ICN066A]]",
  "",
].join("\n");
const REPLY = "Reply energy $E=mc^2$ here";

async function mockReplyInOtherSession(page: Page): Promise<void> {
  await page.route(
    (url) => url.pathname === `/api/sessions/${OTHER_SESSION_ID}`,
    (route) =>
      route.fulfill({
        json: [
          { type: "session_meta", roleId: "general", sessionId: OTHER_SESSION_ID },
          { type: "text", source: "user", message: "Something else" },
          { type: "text", source: "assistant", message: REPLY },
        ],
      }),
  );
}

test("a presented document gets the host's syntax colours, file links and wiki embeds", async ({ page }) => {
  await mockPresentDocument(page, { content: DOC_CONTENT });
  await openSession(page);
  await expect(page.locator(".hljs-keyword").filter({ hasText: "const" }).first()).toBeVisible();
  await expect(page.locator('a[data-workspace-path="artifacts/a/report.pdf"]').first()).toBeVisible();
  await expect(page.locator("[data-code-copy]").first()).toBeAttached();
  await expect(page.locator('a[href*="B00ICN066A"]').first()).toBeAttached();
});

test("an image-shaped part of a formula is not resolved as an image", async ({ page }) => {
  await mockPresentDocument(page, { content: DOC_CONTENT });
  await openSession(page);
  await expect(page.locator(".math-inline").filter({ hasText: "n![k](x.png)" }).first()).toBeAttached();
});

test("a reply reads the same after a document has been opened", async ({ page }) => {
  await mockPresentDocument(page, { content: DOC_CONTENT });
  await mockReplyInOtherSession(page);
  await openSession(page);
  await expect(page.locator(".hljs-keyword").first()).toBeVisible();
  await switchToOtherSession(page);
  await expect(page.getByText(REPLY).first()).toBeVisible();
  await expect(page.locator("[data-math-pending]")).toHaveCount(0);
});
