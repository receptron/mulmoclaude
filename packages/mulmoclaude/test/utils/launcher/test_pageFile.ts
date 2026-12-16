// The launcher's progress and error pages: one file per launch, and old ones
// swept, touching nothing but what the launcher itself writes.

import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { launcherPageName, publishPage, removeStalePages, STALE_PAGE_AGE_MS, stalePageNames } from "../../../server/utils/launcher/page-file.mjs";
import { showPage } from "../../../server/utils/launcher/start.mjs";
import { ONE_DAY_MS, ONE_SECOND_MS } from "../../../server/utils/time.js";

const NOW_MS = 1_800_000_000_000;
const OWNER_ONLY_MODE = 0o600;
const PERMISSION_BITS = 0o777;
const LAUNCH_ID = "0123456789abcdef";
const posixOnly = { skip: process.platform === "win32" };

const dirs: string[] = [];
function makeDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "mulmo-launcher-page-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const OLD_MS = NOW_MS - ONE_DAY_MS - ONE_SECOND_MS;
const old = (name: string) => ({ name, isFile: true, mtimeMs: OLD_MS });
const fresh = (name: string) => ({ name, isFile: true, mtimeMs: NOW_MS - ONE_SECOND_MS });

function ageFile(path: string): void {
  const longAgo_s = (Date.now() - ONE_DAY_MS - ONE_SECOND_MS) / ONE_SECOND_MS;
  utimesSync(path, longAgo_s, longAgo_s);
}

describe("STALE_PAGE_AGE_MS", () => {
  it("is one day", () => assert.equal(STALE_PAGE_AGE_MS, ONE_DAY_MS));
});

describe("launcherPageName", () => {
  it("names the page by kind and launch", () => {
    assert.equal(launcherPageName("starting", LAUNCH_ID), `mulmoclaude-starting-${LAUNCH_ID}.html`);
    assert.equal(launcherPageName("error", LAUNCH_ID), `mulmoclaude-error-${LAUNCH_ID}.html`);
  });
});

describe("stalePageNames", () => {
  it("picks pages of both kinds older than the limit", () => {
    const entries = [old(`mulmoclaude-starting-${LAUNCH_ID}.html`), old(`mulmoclaude-error-${LAUNCH_ID}.html`)];
    assert.deepEqual(
      stalePageNames(entries, NOW_MS),
      entries.map(({ name }) => name),
    );
  });

  it("keeps a page within the limit or exactly at it", () => {
    const atLimit = { name: `mulmoclaude-error-${LAUNCH_ID}.html`, isFile: true, mtimeMs: NOW_MS - ONE_DAY_MS };
    assert.deepEqual(stalePageNames([fresh(`mulmoclaude-starting-${LAUNCH_ID}.html`), atLimit], NOW_MS), []);
  });

  it("keeps anything that is not a regular file", () => {
    assert.deepEqual(stalePageNames([{ ...old(`mulmoclaude-error-${LAUNCH_ID}.html`), isFile: false }], NOW_MS), []);
  });

  it("matches only names the launcher writes, one width at a time", () => {
    const names = [
      `mulmoclaude-starting-${LAUNCH_ID.slice(1)}.html`,
      `mulmoclaude-starting-${LAUNCH_ID}0.html`,
      "mulmoclaude-error-20260101.html",
      `mulmoclaude-starting-${LAUNCH_ID.toUpperCase()}.html`,
      `mulmoclaude-starting-${"g".repeat(LAUNCH_ID.length)}.html`,
      `mulmoclaude-other-${LAUNCH_ID}.html`,
      `mulmoclaude-starting-${LAUNCH_ID}.htm`,
      `xmulmoclaude-error-${LAUNCH_ID}.html`,
      `mulmoclaude-starting-${LAUNCH_ID}.html.tmp`,
      "mulmoclaude-starting.html",
      "mulmoclaude-error.html",
      "launcher.log",
      "",
    ];
    assert.deepEqual(stalePageNames(names.map(old), NOW_MS), []);
  });

  it("handles an empty directory", () => assert.deepEqual(stalePageNames([], NOW_MS), []));
});

describe("publishPage", () => {
  it("gives two launches their own pages, each holding what it wrote", () => {
    const dir = makeDir();
    const first = publishPage(dir, "starting", "first launch");
    const second = publishPage(dir, "starting", "second launch");
    assert.notEqual(first, second);
    assert.equal(readFileSync(first, "utf-8"), "first launch");
    assert.equal(readFileSync(second, "utf-8"), "second launch");
    assert.deepEqual(readdirSync(dir).sort(), [basename(first), basename(second)].sort());
  });

  it("creates the page owner-only: it carries a pairing code", posixOnly, () => {
    const page = publishPage(makeDir(), "starting", "x");
    assert.equal(statSync(page).mode & PERMISSION_BITS, OWNER_ONLY_MODE);
  });

  it("creates the directory when it is missing", () => {
    const dir = join(makeDir(), "nested", "cache");
    assert.equal(readFileSync(publishPage(dir, "starting", "x"), "utf-8"), "x");
  });

  it("surfaces a write failure and leaves nothing behind", posixOnly, () => {
    const dir = makeDir();
    mkdirSync(join(dir, "ro"), { mode: 0o500 });
    assert.throws(() => publishPage(join(dir, "ro"), "error", "x"), /EACCES|EPERM/);
    assert.deepEqual(readdirSync(join(dir, "ro")), []);
  });
});

describe("removeStalePages", () => {
  it("removes old pages of both kinds that the launcher wrote", () => {
    const dir = makeDir();
    const pages = [publishPage(dir, "starting", "a"), publishPage(dir, "error", "b")];
    pages.forEach(ageFile);
    removeStalePages(dir);
    assert.deepEqual(readdirSync(dir), []);
  });

  it("keeps fresh pages, old fixed-name pages, unrelated files, links and directories", posixOnly, () => {
    const dir = makeDir();
    const recent = publishPage(dir, "starting", "now");
    const legacy = join(dir, "mulmoclaude-starting.html");
    const unrelated = join(dir, "notes.txt");
    const target = join(dir, "target.txt");
    const link = join(dir, `mulmoclaude-error-${LAUNCH_ID}.html`);
    const matchingDir = join(dir, `mulmoclaude-starting-${"f".repeat(LAUNCH_ID.length)}.html`);
    [legacy, unrelated, target].forEach((path) => writeFileSync(path, "x"));
    symlinkSync(target, link);
    mkdirSync(matchingDir);
    writeFileSync(join(matchingDir, "inside"), "x");
    [legacy, unrelated, target, join(matchingDir, "inside"), matchingDir].forEach(ageFile);

    removeStalePages(dir);

    assert.deepEqual(readdirSync(dir).sort(), [recent, legacy, unrelated, target, link, matchingDir].map((path) => basename(path)).sort());
  });

  it("goes on past an entry it cannot remove", posixOnly, () => {
    const dir = makeDir();
    const matchingDir = join(dir, `mulmoclaude-error-${"a".repeat(LAUNCH_ID.length)}.html`);
    mkdirSync(matchingDir);
    ageFile(matchingDir);
    const page = publishPage(dir, "starting", "old");
    ageFile(page);
    removeStalePages(dir);
    assert.deepEqual(readdirSync(dir), [basename(matchingDir)]);
  });

  it("never throws, even when a stale page cannot be removed", posixOnly, () => {
    const dir = makeDir();
    const page = publishPage(dir, "starting", "old");
    ageFile(page);
    chmodSync(dir, 0o500);
    try {
      assert.doesNotThrow(() => removeStalePages(dir));
    } finally {
      chmodSync(dir, 0o700);
    }
  });

  it("does nothing when the directory does not exist", () => {
    assert.doesNotThrow(() => removeStalePages(join(makeDir(), "missing")));
  });
});

describe("showPage", () => {
  it("sweeps old pages, writes this one and hands its path to the opener", () => {
    const dir = makeDir();
    const stale = publishPage(dir, "error", "old");
    ageFile(stale);
    const opened: string[] = [];
    const path = showPage("<p>hi</p>", { tmpDir: dir, kind: "starting" }, (target) => opened.push(target));
    assert.deepEqual(opened, [path]);
    assert.equal(readFileSync(path, "utf-8"), "<p>hi</p>");
    assert.deepEqual(readdirSync(dir), [basename(path)]);
  });
});
