// E2E for the presentDocument source editor's bookmark rail.
//
// The user-visible contract: while the markdown source editor is open, every
// place matching the configured bookmark regex gets a clickable triangle in a
// rail down the editor's left edge, positioned at that place's position in the
// whole document; clicking one scrolls the editor there. The pattern comes from
// the host-neutral `~/.config/mulmo/config.json` over the plugin's
// `bookmarkPattern` dispatch, with `^\.\.\.` as the shipped default.

import { test, expect, type Page } from "@playwright/test";
import { ONE_SECOND_MS } from "../../packages/mulmoclaude/server/utils/time.ts";
import { caretLine, editorScroller, mockPresentDocument, openSession, openSourceEditor, sourceEditor } from "../fixtures/present-document";

// Three bookmarks spread through a document long enough for the editor to
// scroll: the rail's positions only mean something against real distance.
const FILLER = Array.from({ length: 40 }, (_unused, index) => `line ${index} of filler text`).join("\n");
const DOC_CONTENT = ["# Bookmarked document", "", "...first mark", FILLER, "...second mark", FILLER, "...third mark", FILLER, ""].join("\n");

const markers = (page: Page) => page.locator(".bookmark-marker");

/** The text of the first source line fully below the scroller's top edge.
 *  CodeMirror's `scrollIntoView(…, { y: "start" })` leaves a small margin above
 *  the target line, so the line before it ends just short of the edge. */
async function topVisibleLine(page: Page): Promise<string> {
  return editorScroller(page).evaluate((scroller) => {
    const edge = scroller.getBoundingClientRect().top;
    const lines = Array.from(scroller.querySelectorAll<HTMLElement>(".cm-line"));
    return lines.find((line) => line.getBoundingClientRect().top >= edge)?.textContent ?? "";
  });
}

test.describe("presentDocument — source-editor bookmark rail", () => {
  test("marks every default `...` bookmark, ordered down the rail", async ({ page }) => {
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);

    await expect(markers(page)).toHaveCount(3);
    await expect(markers(page).first()).toHaveAttribute("title", "...first mark");
    await expect(markers(page).nth(1)).toHaveAttribute("title", "...second mark");
    await expect(markers(page).nth(2)).toHaveAttribute("title", "...third mark");

    // Each marker sits lower than the one before it — the rail's whole point is
    // that a bookmark's height IS its position in the document.
    const tops = await markers(page).evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().top));
    expect(tops).toHaveLength(3);
    expect(tops[1] ?? 0).toBeGreaterThan(tops[0] ?? 0);
    expect(tops[2] ?? 0).toBeGreaterThan(tops[1] ?? 0);
  });

  test("clicking a marker scrolls the editor to it and puts the caret there", async ({ page }) => {
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);
    expect(await editorScroller(page).evaluate((node) => node.scrollTop)).toBe(0);

    await markers(page).nth(2).click();

    await expect.poll(async () => editorScroller(page).evaluate((node) => node.scrollTop), { timeout: 5 * ONE_SECOND_MS }).toBeGreaterThan(0);
    await expect(caretLine(page)).toHaveText("...third mark");
  });

  test("lands ON the bookmarked line, not near it", async ({ page }) => {
    // The regression this guards: positions derived from a character offset as
    // a fraction of the document length overshot the mark — a blank line and a
    // wrapped paragraph carry very different characters per line of height.
    await mockPresentDocument(page, { content: DOC_CONTENT });
    await openSourceEditor(page);
    await expect(markers(page)).toHaveCount(3);

    for (const [index, expected] of ["...first mark", "...second mark", "...third mark"].entries()) {
      await markers(page).nth(index).click();
      await expect.poll(async () => topVisibleLine(page), { timeout: 5 * ONE_SECOND_MS }).toBe(expected);
    }
  });

  for (const [label, ending] of [
    ["CRLF", "\r\n"],
    ["lone CR", "\r"],
  ] as const) {
    test(`lands correctly in a document saved with ${label} line endings`, async ({ page }) => {
      // The editor joins lines with `\n` whatever the file used. For CRLF that
      // makes the raw text one character longer per preceding line, so an offset
      // taken from the raw text would land a line early and drift further down.
      await mockPresentDocument(page, { content: DOC_CONTENT.replace(/\n/g, ending) });
      await openSourceEditor(page);
      await expect(markers(page)).toHaveCount(3);

      await markers(page).nth(2).click();
      await expect(caretLine(page)).toHaveText("...third mark", { timeout: 5 * ONE_SECOND_MS });
    });
  }

  test("honours a pattern configured in the shared global config", async ({ page }) => {
    // A different pattern must replace the default outright, not add to it.
    await mockPresentDocument(page, { content: DOC_CONTENT, pattern: "^# " });
    await openSourceEditor(page);

    await expect(markers(page)).toHaveCount(1);
    await expect(markers(page).first()).toHaveAttribute("title", "# Bookmarked document");
  });

  test("falls back to the default when the host cannot answer", async ({ page }) => {
    await mockPresentDocument(page, { content: DOC_CONTENT, pattern: "fail" });
    await openSourceEditor(page);

    await expect(markers(page)).toHaveCount(3);
  });

  test("shows no rail while the editor is closed, or when nothing matches", async ({ page }) => {
    await mockPresentDocument(page, { content: DOC_CONTENT, pattern: "^NOTHING-MATCHES-THIS" });

    await openSession(page);
    await expect(page.getByRole("button", { name: "Edit Markdown Source" })).toBeVisible({ timeout: 10 * ONE_SECOND_MS });
    await expect(page.locator(".bookmark-rail")).toHaveCount(0);

    await page.getByRole("button", { name: "Edit Markdown Source" }).click();
    await expect(sourceEditor(page).locator(".cm-content")).toBeVisible();
    await expect(page.locator(".bookmark-rail")).toHaveCount(0);
  });
});
