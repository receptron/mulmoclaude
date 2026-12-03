// Settings → Installed plugins (#3703): the ledger list, the two-step install, removal, and the two
// orderings the page must not get wrong — a Check still running, and a list read that answers late.

import { test, expect, type Page, type Route } from "@playwright/test";
import { mockAllApis } from "../fixtures/api";

interface Row {
  name: string;
  version: string;
  source: string | null;
  installedAt: string;
  toolName: string | null;
}

const WEATHER: Row = {
  name: "@gui-chat-plugin/weather",
  version: "2.1.0",
  source: "npm:@gui-chat-plugin/weather@2.1.0",
  installedAt: "2026-12-02T00:00:00.000Z",
  toolName: null,
};
const PLAN = { name: WEATHER.name, version: WEATHER.version, source: WEATHER.source, tgz: "gui-chat-plugin-weather-2.1.0-abc.tgz", replaces: null };
const LEDGER_PATH = "/ws/plugins/plugins.json";
const FILE_REFUSAL = "a package file on disk is installed from the terminal: npx mulmoclaude plugin add <path>.tgz";

interface MockState {
  rows: Row[];
  installs: unknown[];
  /** When set, the FIRST ledger read waits for this before answering, with the rows as they were then. */
  holdFirstList?: Promise<void>;
  /** When set, the plan request waits for this before answering. */
  holdPlan?: Promise<void>;
  /** While true, every ledger read answers with a server error. */
  listFails?: boolean;
}

async function mockInstalledPlugins(page: Page, state: MockState): Promise<void> {
  const listCalls = { count: 0 };
  await page.route(
    (url) => url.pathname === "/api/plugins/runtime/ledger",
    async (route: Route) => {
      listCalls.count += 1;
      if (state.listFails) {
        await route.fulfill({ status: 500, json: { error: "ledger unreadable" } });
        return;
      }
      const snapshot = [...state.rows];
      if (listCalls.count === 1 && state.holdFirstList) await state.holdFirstList;
      await route.fulfill({ json: { ledgerPath: LEDGER_PATH, plugins: snapshot } });
    },
  );
  await page.route(
    (url) => url.pathname === "/api/plugins/runtime/install/plan",
    async (route: Route) => {
      const { source } = route.request().postDataJSON();
      if (state.holdPlan) await state.holdPlan;
      if (String(source).toLowerCase().startsWith("file:")) {
        await route.fulfill({ status: 400, json: { error: FILE_REFUSAL } });
        return;
      }
      await route.fulfill({ json: { plan: PLAN } });
    },
  );
  await page.route(
    (url) => url.pathname === "/api/plugins/runtime/install",
    async (route: Route) => {
      state.installs.push(route.request().postDataJSON());
      state.rows = [WEATHER];
      await route.fulfill({ json: { entry: WEATHER, replaced: null } });
    },
  );
  await page.route(
    (url) => url.pathname === "/api/plugins/runtime/uninstall",
    async (route: Route) => {
      state.rows = [];
      await route.fulfill({ json: { removed: WEATHER.name } });
    },
  );
}

async function openTab(page: Page): Promise<void> {
  await page.goto("/chat");
  await expect(page.getByTestId("app-title")).toBeVisible();
  await page.getByTestId("settings-btn").click();
  await page.getByTestId("settings-tab-installedPlugins").click();
  await expect(page.getByTestId("settings-installed-plugins-tab")).toBeVisible();
}

const released = (): { promise: Promise<void>; release: () => void } => {
  const gate: { release: () => void } = { release: () => undefined };
  const promise = new Promise<void>((resolve) => (gate.release = resolve));
  return { promise, release: () => gate.release() };
};

test.describe("Settings → Installed plugins", () => {
  test.beforeEach(async ({ page }) => {
    await mockAllApis(page);
    page.on("dialog", (dialog) => dialog.accept());
  });

  test("checks, installs exactly the checked plan, and removes", async ({ page }) => {
    const state: MockState = { rows: [], installs: [] };
    await mockInstalledPlugins(page, state);
    await openTab(page);
    await expect(page.getByTestId("installed-plugins-empty")).toBeVisible();

    await page.getByTestId("installed-plugins-source").fill("  @gui-chat-plugin/weather ");
    await page.getByTestId("installed-plugins-check").click();
    await expect(page.getByTestId("installed-plugins-plan")).toContainText("@gui-chat-plugin/weather@2.1.0");
    expect(state.installs).toEqual([]);

    await page.getByTestId("installed-plugins-install").click();
    await expect(page.getByTestId("installed-plugins-restart")).toBeVisible();
    await expect(page.getByTestId("installed-plugins-list")).toContainText("@gui-chat-plugin/weather@2.1.0");
    expect(state.installs).toEqual([{ source: "@gui-chat-plugin/weather", plan: PLAN }]);

    await page.getByTestId("installed-plugins-remove-@gui-chat-plugin/weather").click();
    await expect(page.getByTestId("installed-plugins-empty")).toBeVisible();
  });

  test("shows the server's refusal of a file: source", async ({ page }) => {
    await mockInstalledPlugins(page, { rows: [], installs: [] });
    await openTab(page);
    await page.getByTestId("installed-plugins-source").fill("file:/etc/passwd");
    await page.getByTestId("installed-plugins-check").click();
    await expect(page.getByTestId("installed-plugins-error")).toContainText("npx mulmoclaude plugin add");
    await expect(page.getByTestId("installed-plugins-plan")).toHaveCount(0);
  });

  test("locks the source field while a Check runs, so the plan always matches the field", async ({ page }) => {
    const gate = released();
    await mockInstalledPlugins(page, { rows: [], installs: [], holdPlan: gate.promise });
    await openTab(page);
    const field = page.getByTestId("installed-plugins-source");
    await field.fill("@gui-chat-plugin/weather");
    await page.getByTestId("installed-plugins-check").click();
    await expect(field).toBeDisabled();
    gate.release();
    await expect(page.getByTestId("installed-plugins-plan")).toBeVisible();
    await expect(field).toBeEnabled();
    await field.fill("something-else");
    await expect(page.getByTestId("installed-plugins-plan")).toHaveCount(0);
  });

  test("a failed list read stays on the alert through actions until a list read succeeds", async ({ page }) => {
    const state: MockState = { rows: [], installs: [], listFails: true };
    await mockInstalledPlugins(page, state);
    await openTab(page);
    const alert = page.getByTestId("installed-plugins-error");
    await expect(alert).toHaveText("ledger unreadable");

    const field = page.getByTestId("installed-plugins-source");
    await field.fill("file:/etc/passwd");
    await page.getByTestId("installed-plugins-check").click();
    await expect(alert).toHaveText(FILE_REFUSAL);

    await field.fill("@gui-chat-plugin/weather");
    await page.getByTestId("installed-plugins-check").click();
    await expect(page.getByTestId("installed-plugins-plan")).toBeVisible();
    await expect(alert).toHaveText("ledger unreadable");

    state.listFails = false;
    await page.getByTestId("installed-plugins-install").click();
    await expect(page.getByTestId("installed-plugins-list")).toContainText("@gui-chat-plugin/weather@2.1.0");
    await expect(alert).toHaveCount(0);
  });

  test("Make a plugin activates the skill, closes Settings and starts a chat that asks for it", async ({ page }) => {
    await mockInstalledPlugins(page, { rows: [], installs: [] });
    const stars: unknown[] = [];
    await page.route(
      (url) => url.pathname === "/api/skills/catalog/star",
      async (route: Route) => {
        stars.push(route.request().postDataJSON());
        // Already active is the state the button asks for.
        await route.fulfill({ status: 409, json: { error: 'skill "mc-mulmoclaude-plugin-create" is already active' } });
      },
    );
    await openTab(page);
    const agentPost = page.waitForRequest((request) => request.url().endsWith("/api/agent") && request.method() === "POST");
    await page.getByTestId("installed-plugins-create").click();
    const { message } = (await agentPost).postDataJSON();
    expect(message).toContain("mc-mulmoclaude-plugin-create");
    expect(stars).toEqual([{ source: "preset", slug: "mc-mulmoclaude-plugin-create" }]);
    await expect(page.getByTestId("settings-modal")).not.toBeVisible();
  });

  test("Make a plugin stays in Settings and says why when the skill cannot be activated", async ({ page }) => {
    await mockInstalledPlugins(page, { rows: [], installs: [] });
    await page.route(
      (url) => url.pathname === "/api/skills/catalog/star",
      (route: Route) => route.fulfill({ status: 404, json: { error: "catalog entry not found: preset/mc-mulmoclaude-plugin-create" } }),
    );
    const agentPosts: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/agent") && request.method() === "POST") agentPosts.push(request.url());
    });
    await openTab(page);
    await page.getByTestId("installed-plugins-create").click();
    await expect(page.getByTestId("installed-plugins-error")).toHaveText("catalog entry not found: preset/mc-mulmoclaude-plugin-create");
    await expect(page.getByTestId("settings-modal")).toBeVisible();
    expect(agentPosts).toEqual([]);
  });

  test("Make a plugin starts no chat when the user keeps an unsaved edit open", async ({ page }) => {
    await mockInstalledPlugins(page, { rows: [], installs: [] });
    await page.route(
      (url) => url.pathname === "/api/config",
      (route: Route) =>
        route.request().method() === "GET"
          ? route.fulfill({ json: { settings: { extraAllowedTools: ["mcp__saved_tool"] }, mcp: { servers: [] } } })
          : route.fallback(),
    );
    await page.route(
      (url) => url.pathname === "/api/skills/catalog/star",
      (route: Route) => route.fulfill({ json: { starred: true, slug: "mc-mulmoclaude-plugin-create" } }),
    );
    const agentPosts: string[] = [];
    page.on("request", (request) => {
      if (request.url().endsWith("/api/agent") && request.method() === "POST") agentPosts.push(request.url());
    });
    await page.goto("/chat");
    await expect(page.getByTestId("app-title")).toBeVisible();
    await page.getByTestId("settings-btn").click();
    // The saved value appearing means Settings applied its config, so the edit below is not overwritten.
    const tools = page.getByTestId("settings-tools-textarea");
    await expect(tools).toHaveValue("mcp__saved_tool");
    await tools.fill("mcp__unsaved_edit");
    await page.getByTestId("settings-tab-installedPlugins").click();

    page.removeAllListeners("dialog");
    page.once("dialog", (dialog) => dialog.dismiss());
    await page.getByTestId("installed-plugins-create").click();
    await expect(page.getByTestId("installed-plugins-create")).toBeEnabled();
    await expect(page.getByTestId("settings-modal")).toBeVisible();
    expect(agentPosts).toEqual([]);

    page.once("dialog", (dialog) => dialog.accept());
    const agentPost = page.waitForRequest((request) => request.url().endsWith("/api/agent") && request.method() === "POST");
    await page.getByTestId("installed-plugins-create").click();
    expect((await agentPost).postDataJSON().message).toContain("mc-mulmoclaude-plugin-create");
    await expect(page.getByTestId("settings-modal")).not.toBeVisible();
  });

  test("a list read that answers late does not put an older list back", async ({ page }) => {
    const gate = released();
    const state: MockState = { rows: [], installs: [], holdFirstList: gate.promise };
    await mockInstalledPlugins(page, state);
    await page.goto("/chat");
    await expect(page.getByTestId("app-title")).toBeVisible();
    await page.getByTestId("settings-btn").click();
    await page.getByTestId("settings-tab-installedPlugins").click();
    await page.getByTestId("installed-plugins-source").fill("@gui-chat-plugin/weather");
    await page.getByTestId("installed-plugins-check").click();
    await page.getByTestId("installed-plugins-install").click();
    await expect(page.getByTestId("installed-plugins-list")).toContainText("@gui-chat-plugin/weather@2.1.0");
    const lateRead = page.waitForResponse((response) => response.url().endsWith("/api/plugins/runtime/ledger"));
    gate.release();
    await lateRead;
    // Two frames: the page has applied whatever that answer carried before the list is read again.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(page.getByTestId("installed-plugins-list")).toContainText("@gui-chat-plugin/weather@2.1.0");
  });
});
