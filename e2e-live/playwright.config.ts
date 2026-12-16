import { homedir } from "node:os";
import path from "node:path";

import { defineConfig } from "@playwright/test";

import { ONE_MINUTE_MS } from "../packages/mulmoclaude/server/utils/time.ts";
import { PAIRING_COOKIE_NAME } from "../packages/mulmoclaude/server/api/auth/browserPairing.ts";
import { browserKeyPath, readBrowserKey } from "../packages/mulmoclaude/server/utils/browser-key.mjs";

// e2e-live runs against a live mulmoclaude instance — *not* a
// self-contained suite like `e2e/`. The real Claude API is
// exercised end-to-end (no mockAllApis). Two boot modes are
// supported by overriding `E2E_LIVE_BASE_URL`:
//
//   - dev mode (default): the developer's `yarn dev` on
//     http://localhost:5173, used for routine regression checks
//   - pre-release mode: `npx mulmoclaude@<tarball>` (default port
//     3001), used to verify the published artifact behaves the
//     same way before a release goes out
//
// This config:
//   - assumes a live server is already up on `E2E_LIVE_BASE_URL`
//   - keeps full traces so failed runs can be replayed in the
//     trace viewer (`npx playwright show-trace ...`)
//   - defaults to headless; flip to headed with `HEADED=1` for QA
//     to watch the browser run a scenario step by step

const HEADED = process.env.HEADED === "1";

// Per-category output isolation. The parent /e2e-live skill writes
// into the bare directories; each /e2e-live-<category> skill sets
// E2E_LIVE_REPORT_SUBDIR=<category> so its run lives in its own
// subdirectory and does not stomp the parent's report.
const REPORT_SUBDIR = process.env.E2E_LIVE_REPORT_SUBDIR ?? "";

// Build paths with node:path so Windows backslashes are handled
// correctly — slash-concatenation is a CLAUDE.md cross-platform
// rule violation.
const TEST_RESULTS_DIR = REPORT_SUBDIR ? path.join("..", "test-results-live", REPORT_SUBDIR) : path.join("..", "test-results-live");
const REPORT_OUTPUT_DIR = REPORT_SUBDIR ? path.join("..", "playwright-report-live", REPORT_SUBDIR) : path.join("..", "playwright-report-live");

const BASE_URL = process.env.E2E_LIVE_BASE_URL ?? "http://localhost:5173";

// The live server runs as this user, so its browser key is this user's. While
// the Docker sandbox may run, an unpaired browser is served no token (#3855);
// start every context paired, as a browser opened from the launcher link is.
function pairedStorageState(): {
  cookies: { name: string; value: string; domain: string; path: string; expires: number; httpOnly: boolean; secure: boolean; sameSite: "Lax" }[];
  origins: [];
} {
  const browserKey = readBrowserKey(browserKeyPath(homedir()));
  const cookies =
    browserKey === null
      ? []
      : [
          {
            name: PAIRING_COOKIE_NAME,
            value: browserKey,
            domain: new URL(BASE_URL).hostname,
            path: "/",
            expires: -1,
            httpOnly: true,
            secure: false,
            sameSite: "Lax" as const,
          },
        ];
  return { cookies, origins: [] };
}

export default defineConfig({
  testDir: "./tests",
  outputDir: TEST_RESULTS_DIR,
  timeout: 10 * ONE_MINUTE_MS,
  // The mulmoclaude server processes chat sessions concurrently
  // (each Playwright worker gets its own session id), so running
  // multiple specs in parallel cuts wall time roughly linearly. 3
  // is a conservative ceiling that stays comfortably within Claude
  // subscription rate limits even when every scenario fires off a
  // long-running tool call. Higher Claude tiers and CI tuning can
  // override via `E2E_LIVE_WORKERS=<n>`.
  workers: Number(process.env.E2E_LIVE_WORKERS ?? 3),
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: REPORT_OUTPUT_DIR, open: "on-failure" }]],
  use: {
    baseURL: BASE_URL,
    storageState: pairedStorageState(),
    headless: !HEADED,
    launchOptions: { slowMo: HEADED ? 200 : 0 },
    trace: "on",
    video: "retain-on-failure",
    screenshot: "only-on-failure",
    actionTimeout: ONE_MINUTE_MS,
    navigationTimeout: ONE_MINUTE_MS,
  },
  // chromium runs every spec; webkit only re-runs media.spec.ts so we
  // catch Safari-only iframe / CSP regressions (PR #991 class) without
  // doubling the wall time of the rest of the suite. Mirrors the
  // chromium+webkit split in `../e2e/playwright.config.ts`.
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    {
      name: "webkit",
      use: { browserName: "webkit" },
      testMatch: "media.spec.ts",
    },
  ],
});
