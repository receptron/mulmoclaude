// Spec-local Playwright helpers for the presentDocument source editor.
//
// Mounted the way the canvas mounts it: a `presentDocument` tool_result in a
// session's entries, with the plugin's dispatch route mocked (there is no
// backend in the mock e2e suite).

import { expect, type Locator, type Page, type Route, type WebSocketRoute } from "@playwright/test";
import { mockAllApis } from "./api";
import { ackSocketIoConnect, ENGINE_IO_OPEN_PACKET, parseEventPacket } from "./pubsub";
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
  /** Hold each `saveDoc` this long before it writes, so another writer can land first. */
  writeDelayMs?: number | undefined;
}

const wait = (delayMs: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, delayMs));

/** What the mocked host saw. `saves` collects every `saveDoc` body's text when the
 *  request arrives; `savesAnswered` counts the replies sent, so a test can tell a
 *  write still in flight from one that has landed. `served` is the file on disk:
 *  a save sets it, and a test sets it to stand in for another writer (the agent).
 *  The rest a test may set at any time. */
export interface PresentDocumentMock {
  saves: string[];
  savesAnswered: number;
  served: string;
  /** How many `loadDoc` requests arrived, and how many have been answered. */
  loads: number;
  answered: number;
  /** Answer `loadDoc` with an HTTP error. */
  failLoads: boolean;
  /** Answer `loadDoc` this late, with the file as it was when the read arrived. */
  loadDelayMs: number;
}

async function answerLoad(route: Route, mock: PresentDocumentMock): Promise<void> {
  mock.loads += 1;
  const content = mock.served;
  if (mock.loadDelayMs) await wait(mock.loadDelayMs);
  if (mock.failLoads) await route.fulfill({ status: 500, json: { error: "load failed" } });
  else await route.fulfill({ json: { content } });
  mock.answered += 1;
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
  await page.route(
    (url) => url.pathname === API_ROUTES.plugins.runtimeDispatch.replace(":pkg", "markdown"),
    async (route) => {
      const body = readDispatchBody(route.request().postDataJSON());
      if (body.kind === "loadDoc") return answerLoad(route, mock);
      if (body.kind === "saveDoc") {
        if (opts.writeDelayMs) await wait(opts.writeDelayMs);
        mock.served = body.markdown ?? "";
        mock.saves.push(mock.served);
        if (opts.saveDelayMs) await wait(opts.saveDelayMs);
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
  const mock: PresentDocumentMock = { saves: [], savesAnswered: 0, served: opts.content, loads: 0, answered: 0, failLoads: false, loadDelayMs: 0 };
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

/** The document's file-change channel on the pub/sub socket. Without this mock
 *  the socket never connects, so every save's change event is lost. */
export interface FileChannelMock {
  /** Send the event the host publishes after any write of the document. */
  publish: (mtimeMs: number) => Promise<void>;
}

interface FileChannelSubscription {
  deliver: ((mtimeMs: number) => void) | null;
}

function documentChannelOf(text: string): string | null {
  const packet = parseEventPacket(text);
  if (packet === null || packet.name !== "subscribe" || typeof packet.arg !== "string") return null;
  return packet.arg.endsWith(`file:${PRESENT_DOCUMENT_PATH}`) ? packet.arg : null;
}

function serveFileChannel(webSocket: WebSocketRoute, subscription: FileChannelSubscription): void {
  webSocket.send(ENGINE_IO_OPEN_PACKET);
  webSocket.onMessage((message) => {
    const text = String(message);
    if (ackSocketIoConnect(text, webSocket)) return;
    const channel = documentChannelOf(text);
    if (channel === null) return;
    subscription.deliver = (mtimeMs) => webSocket.send(`42${JSON.stringify(["data", { channel, data: { path: PRESENT_DOCUMENT_PATH, mtimeMs } }])}`);
  });
}

export async function mockFileChannel(page: Page): Promise<FileChannelMock> {
  const subscription: FileChannelSubscription = { deliver: null };
  await page.routeWebSocket(
    (url) => url.pathname.startsWith("/ws/pubsub"),
    (webSocket) => serveFileChannel(webSocket, subscription),
  );
  return {
    async publish(mtimeMs) {
      await expect.poll(() => subscription.deliver !== null).toBe(true);
      subscription.deliver?.(mtimeMs);
    },
  };
}
