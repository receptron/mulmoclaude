// Spec-local Playwright helpers for the presentDocument source editor.
//
// Mounted the way the canvas mounts it: a `presentDocument` tool_result in a
// session's entries, with the plugin's dispatch route mocked (there is no
// backend in the mock e2e suite).

import { expect, type Locator, type Page } from "@playwright/test";
import { mockAllApis } from "./api";
import { API_ROUTES } from "../../packages/mulmoclaude/src/config/apiRoutes";
import { ONE_SECOND_MS } from "../../packages/mulmoclaude/server/utils/time.ts";

export const PRESENT_DOCUMENT_SESSION_ID = "present-document-session";
export const PRESENT_DOCUMENT_TITLE = "Bookmarked document";
export const PRESENT_DOCUMENT_PATH = "artifacts/documents/2026/08/bookmarked.md";
/** A second session with no document in it, to switch to from the sidebar. */
export const OTHER_SESSION_ID = "other-session";

export interface PresentDocumentMockOpts {
  /** The served document. */
  content: string;
  /** What the host reports for `bookmarkPattern`. `undefined` = not configured
   *  (the View falls back to its default); `"fail"` = a host that does not know
   *  the dispatch kind at all. */
  pattern?: string | "fail" | undefined;
  /** Present the content inline (`data.markdown` is the text, no file). */
  inline?: boolean | undefined;
  /** Hold each `saveDoc` response this long, to keep a write in flight. */
  saveDelayMs?: number | undefined;
}

/** What the mocked host saw. `saves` collects every `saveDoc` body's text when the
 *  request arrives; `savesAnswered` counts the replies sent, so a test can tell a
 *  write still in flight from one that has landed. */
export interface PresentDocumentMock {
  saves: string[];
  savesAnswered: number;
}

function presentedData(opts: PresentDocumentMockOpts): Record<string, string> {
  return opts.inline ? { markdown: opts.content } : { markdown: PRESENT_DOCUMENT_PATH, docPath: PRESENT_DOCUMENT_PATH };
}

function otherSessionEntries(): unknown[] {
  return [
    { type: "session_meta", roleId: "general", sessionId: OTHER_SESSION_ID },
    { type: "text", source: "user", message: "Something else" },
  ];
}

function sessionEntries(opts: PresentDocumentMockOpts): unknown[] {
  return [
    { type: "session_meta", roleId: "general", sessionId: PRESENT_DOCUMENT_SESSION_ID },
    { type: "text", source: "user", message: "Show me the document" },
    {
      type: "tool_result",
      source: "tool",
      result: {
        uuid: "markdown-result-1",
        toolName: "presentDocument",
        message: "Presented existing document",
        data: presentedData(opts),
      },
    },
  ];
}

async function mockSession(page: Page, opts: PresentDocumentMockOpts): Promise<void> {
  await mockAllApis(page, {
    sessions: [
      {
        id: PRESENT_DOCUMENT_SESSION_ID,
        title: PRESENT_DOCUMENT_TITLE,
        roleId: "general",
        startedAt: "2026-08-05T10:00:00Z",
        updatedAt: "2026-08-05T10:05:00Z",
      },
      {
        id: OTHER_SESSION_ID,
        title: "Another conversation",
        roleId: "general",
        startedAt: "2026-08-04T10:00:00Z",
        updatedAt: "2026-08-04T10:05:00Z",
      },
    ],
  });
  await page.route(
    (url) => url.pathname.startsWith("/api/sessions/") && url.pathname !== "/api/sessions",
    (route, request) =>
      route.fulfill({ json: new URL(request.url()).pathname.endsWith(`/${OTHER_SESSION_ID}`) ? otherSessionEntries() : sessionEntries(opts) }),
  );
}

interface DispatchBody {
  kind?: string | undefined;
  markdown?: string | undefined;
}

function stringField(raw: object, key: string): string | undefined {
  const value: unknown = Reflect.get(raw, key);
  return typeof value === "string" ? value : undefined;
}

function readDispatchBody(raw: unknown): DispatchBody {
  if (typeof raw !== "object" || raw === null) return {};
  return { kind: stringField(raw, "kind"), markdown: stringField(raw, "markdown") };
}

async function mockDispatch(page: Page, opts: PresentDocumentMockOpts, mock: PresentDocumentMock): Promise<void> {
  // A load after a save reads what was saved, as a real host would.
  let served = opts.content;
  await page.route(
    (url) => url.pathname === API_ROUTES.plugins.runtimeDispatch.replace(":pkg", "markdown"),
    async (route) => {
      const body = readDispatchBody(route.request().postDataJSON());
      if (body.kind === "loadDoc") return route.fulfill({ json: { content: served } });
      if (body.kind === "saveDoc") {
        served = body.markdown ?? "";
        mock.saves.push(served);
        if (opts.saveDelayMs) await new Promise((resolve) => setTimeout(resolve, opts.saveDelayMs));
        await route.fulfill({ json: {} });
        mock.savesAnswered += 1;
        return undefined;
      }
      if (body.kind === "bookmarkPattern") {
        if (opts.pattern === "fail") return route.fulfill({ status: 400, json: { error: "unrecognised dispatch payload" } });
        return route.fulfill({ json: { pattern: opts.pattern ?? null } });
      }
      return route.fulfill({ json: {} });
    },
  );
}

export async function mockPresentDocument(page: Page, opts: PresentDocumentMockOpts): Promise<PresentDocumentMock> {
  const mock: PresentDocumentMock = { saves: [], savesAnswered: 0 };
  await mockSession(page, opts);
  await mockDispatch(page, opts, mock);
  return mock;
}

export const sourceEditor = (page: Page): Locator => page.getByTestId("markdown-source-editor");
export const editorScroller = (page: Page): Locator => sourceEditor(page).locator(".cm-scroller");
/** The line holding the caret — CodeMirror marks it `.cm-activeLine`. */
export const caretLine = (page: Page): Locator => sourceEditor(page).locator(".cm-activeLine");

export async function openSession(page: Page): Promise<void> {
  await page.goto(`/?session=${PRESENT_DOCUMENT_SESSION_ID}`);
  await expect(page.getByText(PRESENT_DOCUMENT_TITLE).first()).toBeVisible({ timeout: 10 * ONE_SECOND_MS });
}

/** Switch to the other session from the sidebar, without reloading the page. */
export async function switchToOtherSession(page: Page): Promise<void> {
  const toggle = page.getByTestId("session-history-toggle-off");
  if (await toggle.isVisible()) await toggle.click();
  await page.getByTestId(`session-item-${OTHER_SESSION_ID}`).click();
  await expect(page).toHaveURL(new RegExp(OTHER_SESSION_ID));
}

/** Open the session and the markdown source editor inside it. */
export async function openSourceEditor(page: Page): Promise<void> {
  await openSession(page);
  await page.getByRole("button", { name: "Edit Markdown Source" }).click();
  await expect(sourceEditor(page).locator(".cm-content")).toBeVisible();
}
