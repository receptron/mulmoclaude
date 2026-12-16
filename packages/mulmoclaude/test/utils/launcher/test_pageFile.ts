// The launcher's progress and error pages: one file per launch, published
// whole, and old ones swept.

import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { launcherPageName, publishPage, removeStalePages, STALE_PAGE_AGE_MS, stalePageNames } from "../../../server/utils/launcher/page-file.mjs";

const NOW_MS = 1_800_000_000_000;
const ONE_SECOND_MS = 1000;
const OWNER_ONLY_MODE = 0o600;
const PERMISSION_BITS = 0o777;
const posixOnly = { skip: process.platform === "win32" };

const dirs: string[] = [];
function makeDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "mulmo-launcher-page-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const old = (name: string) => ({ name, mtimeMs: NOW_MS - STALE_PAGE_AGE_MS - ONE_SECOND_MS });
const fresh = (name: string) => ({ name, mtimeMs: NOW_MS - ONE_SECOND_MS });

describe("launcherPageName", () => {
  it("names the page by kind and launch", () => {
    assert.equal(launcherPageName("starting", "ab12"), "mulmoclaude-starting-ab12.html");
    assert.equal(launcherPageName("error", "ab12"), "mulmoclaude-error-ab12.html");
  });
});

describe("stalePageNames", () => {
  it("picks launcher pages and drafts older than the limit", () => {
    const entries = [
      old("mulmoclaude-starting-0a1b.html"),
      old("mulmoclaude-error-0a1b.html"),
      old("mulmoclaude-starting.html"),
      old("mulmoclaude-error.html"),
      old("mulmoclaude-starting-0a1b.html.ff00.tmp"),
    ];
    assert.deepEqual(
      stalePageNames(entries, NOW_MS),
      entries.map(({ name }) => name),
    );
  });

  it("keeps a page still within the limit, so a browser opening it now finds it", () => {
    assert.deepEqual(stalePageNames([fresh("mulmoclaude-starting-0a1b.html"), fresh("mulmoclaude-error.html")], NOW_MS), []);
  });

  it("keeps a page exactly at the limit", () => {
    assert.deepEqual(stalePageNames([{ name: "mulmoclaude-error-0a.html", mtimeMs: NOW_MS - STALE_PAGE_AGE_MS }], NOW_MS), []);
  });

  it("never touches anything else in the directory", () => {
    const names = [
      "launcher.log",
      "mulmoclaude-starting-XYZ.html",
      "mulmoclaude-other-0a.html",
      "mulmoclaude-starting-0a.htm",
      "xmulmoclaude-error-0a.html",
      "mulmoclaude-starting-0a.html.bak",
      "mulmoclaude-starting-0a.html.zz.tmp",
      "",
    ];
    assert.deepEqual(stalePageNames(names.map(old), NOW_MS), []);
  });

  it("handles an empty directory", () => {
    assert.deepEqual(stalePageNames([], NOW_MS), []);
  });
});

describe("publishPage", () => {
  it("gives two launches their own pages, each holding what it wrote", () => {
    const dir = makeDir();
    const first = publishPage(dir, "starting", "first launch");
    const second = publishPage(dir, "starting", "second launch");
    assert.notEqual(first, second);
    assert.equal(readFileSync(first, "utf-8"), "first launch");
    assert.equal(readFileSync(second, "utf-8"), "second launch");
  });

  it("leaves no draft behind", () => {
    const dir = makeDir();
    publishPage(dir, "error", "x");
    assert.deepEqual(
      readdirSync(dir).filter((name) => name.endsWith(".tmp")),
      [],
    );
  });

  it("creates the page owner-only: it carries a pairing code", posixOnly, () => {
    const page = publishPage(makeDir(), "starting", "x");
    assert.equal(statSync(page).mode & PERMISSION_BITS, OWNER_ONLY_MODE);
  });

  it("creates the directory when it is missing", () => {
    const dir = join(makeDir(), "nested", "cache");
    assert.equal(readFileSync(publishPage(dir, "starting", "x"), "utf-8"), "x");
  });
});

describe("removeStalePages", () => {
  it("removes old pages and keeps fresh ones and unrelated files", () => {
    const dir = makeDir();
    const stale = join(dir, "mulmoclaude-starting.html");
    const recent = publishPage(dir, "starting", "now");
    const unrelated = join(dir, "notes.txt");
    writeFileSync(stale, "old");
    writeFileSync(unrelated, "keep");
    const longAgo_s = (Date.now() - STALE_PAGE_AGE_MS - ONE_SECOND_MS) / ONE_SECOND_MS;
    utimesSync(stale, longAgo_s, longAgo_s);
    utimesSync(unrelated, longAgo_s, longAgo_s);

    removeStalePages(dir);

    assert.deepEqual(readdirSync(dir).sort(), [recent, unrelated].map((path) => path.slice(dir.length + 1)).sort());
  });

  it("does nothing when the directory does not exist", () => {
    assert.doesNotThrow(() => removeStalePages(join(makeDir(), "missing")));
  });
});
