import { test, expect, type Page } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

// Serves a fake session whose only tool_result is a `presentShapeScript`
// document. The View parses the ShapeScript and renders it with Three.js;
// we verify the result is previewable in the sidebar, opens in the canvas,
// and that the parser did not reject the script.

const SCRIPT = `define count 4
for i in 1 to count {
    cube {
        position (i * 2 - 5) 0 0
        size 1
        color (i / count) 0.5 (1 - i / count)
    }
}`;

async function setupShapeScriptSession(page: Page) {
  await mockAllApis(page, {
    sessions: [
      {
        id: "shapescript-session",
        title: "ShapeScript Session",
        roleId: "artist",
        startedAt: "2026-04-14T10:00:00Z",
        updatedAt: "2026-04-14T10:05:00Z",
      },
    ],
  });

  await page.route(
    (url) => url.pathname.startsWith("/api/sessions/") && url.pathname !== "/api/sessions",
    (route) =>
      route.fulfill({
        json: [
          { type: "session_meta", roleId: "artist", sessionId: "shapescript-session" },
          { type: "text", source: "user", message: "Draw four cubes" },
          {
            type: "tool_result",
            source: "tool",
            result: {
              uuid: "result-shapescript-1",
              toolName: "presentShapeScript",
              message: "Created 3D visualization: Cube Row",
              title: "Cube Row",
              data: { script: SCRIPT },
            },
          },
        ],
      }),
  );
}

test.describe("shapescript plugin rendering", () => {
  test.beforeEach(async ({ page }) => {
    await setupShapeScriptSession(page);
  });

  test("opens the 3D view from the sidebar preview", async ({ page }) => {
    await page.goto("/chat/shapescript-session");
    await expect(page.getByTestId("app-title")).toBeVisible();

    await expect(page.locator('[data-testid="shapescript-preview"]')).toBeVisible();
    await page.getByText("Cube Row").first().click();

    await expect(page.locator('[data-testid="shapescript-view"]')).toBeVisible();
    await expect(page.locator('[data-testid="shapescript-viewport"]')).toBeVisible();
    await expect(page.locator('[data-testid="shapescript-parse-error"]')).toHaveCount(0);
    // The formats live in one Download menu; open it to see them.
    const downloadMenu = page.getByTestId("shapescript-download-menu");
    await expect(downloadMenu).toBeEnabled();
    await downloadMenu.click();
    for (const format of ["usdz", "glb", "stl"]) await expect(page.getByTestId(`shapescript-download-${format}`)).toBeEnabled();
    // The open panel stays inside the view, whatever width the pane has.
    const viewBox = await page.getByTestId("shapescript-view").boundingBox();
    const panelBox = await page.getByTestId("shapescript-download-menu-panel").boundingBox();
    expect(panelBox && viewBox && panelBox.x >= viewBox.x && panelBox.x + panelBox.width <= viewBox.x + viewBox.width).toBe(true);
    // ...and refits when the pane is resized while it is open.
    await page.setViewportSize({ width: 900, height: 720 });
    await expect(page.getByTestId("shapescript-download-menu-panel")).toBeVisible();
    await expect(async () => {
      const narrowView = await page.getByTestId("shapescript-view").boundingBox();
      const narrowPanel = await page.getByTestId("shapescript-download-menu-panel").boundingBox();
      expect(narrowPanel && narrowView && narrowPanel.x >= narrowView.x && narrowPanel.x + narrowPanel.width <= narrowView.x + narrowView.width).toBe(true);
    }).toPass();
    // Escape closes it and hands focus back to the trigger; a click outside closes it too.
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("shapescript-download-menu-panel")).toHaveCount(0);
    await expect(downloadMenu).toBeFocused();
    await downloadMenu.click();
    await expect(page.getByTestId("shapescript-download-menu-panel")).toBeVisible();
    await page.getByTestId("shapescript-viewport").click({ position: { x: 5, y: 5 } });
    await expect(page.getByTestId("shapescript-download-menu-panel")).toHaveCount(0);
    // Picking a format closes the panel and returns focus to the trigger too.
    // The click is stubbed at the anchor so the test does not save a file.
    await page.evaluate(() => (HTMLAnchorElement.prototype.click = () => undefined));
    await downloadMenu.click();
    await page.getByTestId("shapescript-download-stl").click();
    await expect(page.getByTestId("shapescript-download-menu-panel")).toHaveCount(0);
    await expect(downloadMenu).toBeFocused();
    // Copy lives at the right end of the "Edit Mulmo3DScript" bar and must not
    // toggle the editor it sits on.
    const source = page.locator('[data-testid="shapescript-view"] details.script-source');
    await expect(source.locator("summary")).toContainText("Edit Mulmo3DScript Source");
    await expect(source).not.toHaveAttribute("open", "");
    await page.getByTestId("shapescript-copy-script").click();
    await expect(source).not.toHaveAttribute("open", "");
  });

  test("validates edited geometry and renders completed builders", async ({ page }) => {
    await page.goto("/chat/shapescript-session");
    await page.getByText("Cube Row").first().click();
    const view = page.getByTestId("shapescript-view");
    await view.locator("summary").click();
    const editor = view.locator("textarea");
    const apply = view.locator("button.apply-btn");
    const download = page.getByTestId("shapescript-download-menu");
    await expect(download).toBeEnabled();
    await download.click();
    await expect(page.getByTestId("shapescript-download-menu-panel")).toBeVisible();
    await editor.fill("cube { size missing }");
    // A dirty editor cannot be exported: every format is built from the
    // APPLIED script, which is what the viewport shows, not from unsaved edits.
    // The menu that was open closes with it.
    await expect(download).toBeDisabled();
    await expect(page.getByTestId("shapescript-download-menu-panel")).toHaveCount(0);
    await apply.click();
    await expect(page.getByTestId("shapescript-parse-error")).toContainText("Undefined variable: missing");
    // Failed edits remain unsaved and can be corrected in place.
    await expect(apply).toBeEnabled();
    for (const script of [
      "loft {\n square\n translate 0 0 2\n circle\n}",
      "hull {\n cube\n cube { position 2 0 0 }\n}",
      "stencil {\n cube { color 1 0 0 }\n cube {\n  position 0.5 0 0\n  color 0 1 0\n }\n}",
    ]) {
      await editor.fill(script);
      await apply.click();
      await expect(page.getByTestId("shapescript-parse-error")).toHaveCount(0);
      await expect(apply).toBeDisabled();
      await expect(download).toBeEnabled();
      await expect(view.locator("canvas")).toBeVisible();
    }
  });
});
