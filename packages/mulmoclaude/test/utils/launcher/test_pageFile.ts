// The launcher's progress and error pages: one file per page shown, and old ones
// swept. The sweep trusts names: in the launcher's private cache dir, a regular
// file named like one it writes is taken to be one.

import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { launcherPageName, publishPage, removeStalePages, STALE_PAGE_AGE_MS, stalePageNames } from "../../../server/utils/launcher/page-file.mjs";
import { showPage } from "../../../server/utils/launcher/start.mjs";
import { ONE_DAY_MS, ONE_SECOND_MS } from "../../../server/utils/time.js";

const NOW_MS = 1_800_000_000_000;
const OWNER_ONLY_MODE = 0o600;
const PERMISSION_BITS = 0o777;
const LAUNCH_ID = "0123456789abcdef";
const LARGE_PAGE_BYTES = 1_000_000;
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

describe("publishPage — failures", () => {
  it("removes a page whose write failed after it was created, and reports the write's error", () => {
    const dir = makeDir();
    const failure = new Error("disk full");
    const failingWrite = () => {
      throw failure;
    };
    assert.throws(
      () => publishPage(dir, "starting", "x", { write: failingWrite }),
      (err: unknown) => err === failure,
    );
    assert.deepEqual(readdirSync(dir), []);
  });

  it("leaves a page that already has the name alone, with its contents", () => {
    const dir = makeDir();
    const taken = publishPage(dir, "error", "first", { launchId: LAUNCH_ID });
    assert.throws(() => publishPage(dir, "error", "second", { launchId: LAUNCH_ID }), /EEXIST/);
    assert.equal(readFileSync(taken, "utf-8"), "first");
  });

  it("never returns a page cut short by a write the system stopped early", posixOnly, () => {
    const dir = makeDir();
    const pageFile = pathToFileURL(fileURLToPath(new URL("../../../server/utils/launcher/page-file.mjs", import.meta.url))).href;
    const script = [
      `const { publishPage } = await import(${JSON.stringify(pageFile)});`,
      `try { publishPage(${JSON.stringify(dir)}, "starting", "x".repeat(${LARGE_PAGE_BYTES})); console.log("returned"); }`,
      `catch (err) { console.log("threw " + err.code); }`,
    ].join(" ");
    // A file-size limit with SIGXFSZ ignored makes the kernel accept only part of a write.
    // Node re-adds NODE_V8_COVERAGE to a child's env, so it is unset in the shell: under
    // the same limit the child's coverage file would be cut and fail the coverage run.
    const output = execFileSync(
      "bash",
      ["-c", `trap '' XFSZ; ulimit -f 1; unset NODE_V8_COVERAGE; exec "$0" --input-type=module -e "$1"`, process.execPath, script],
      {
        encoding: "utf-8",
      },
    );
    assert.equal(output.trim(), "threw EFBIG");
    assert.deepEqual(readdirSync(dir), []);
  });

  it("writes a large page whole", () => {
    const html = "x".repeat(LARGE_PAGE_BYTES);
    assert.equal(readFileSync(publishPage(makeDir(), "starting", html), "utf-8"), html);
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

  it("goes on to the next stale page when one removal fails", () => {
    const dir = makeDir();
    const pages = [publishPage(dir, "error", "a"), publishPage(dir, "starting", "b")];
    pages.forEach(ageFile);
    const attempted: string[] = [];
    const failFirst = (path: string, options: { force: boolean }) => {
      attempted.push(path);
      if (attempted.length === 1) throw new Error("busy");
      rmSync(path, options);
    };
    removeStalePages(dir, Date.now(), failFirst);
    assert.equal(attempted.length, pages.length);
    assert.equal(readdirSync(dir).length, 1);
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
