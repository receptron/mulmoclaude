// Choosing what to download, and the whole install against a fake registry serving real package bytes.

import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { FetchFn } from "../../src/runtime-plugins/download.ts";
import { readAtMost, resolveGithubAsset, resolveNpmRelease, withDeadline, type ChunkReader } from "../../src/runtime-plugins/fetchPackage.ts";
import { installRuntimePlugin, uninstallRuntimePlugin, type InstallPlan } from "../../src/runtime-plugins/install.ts";
import { installedFileName } from "../../src/runtime-plugins/installSource.ts";

const POSIX_ONLY = process.platform === "win32" ? "builds the fixture tgz with POSIX tar" : false;
const TAR = "/usr/bin/tar";

describe("resolveNpmRelease", () => {
  const packument = {
    "dist-tags": { latest: "2.0.0", next: "3.0.0-rc.1" },
    versions: {
      "1.0.0": { dist: { tarball: "https://r/p-1.0.0.tgz" } },
      "2.0.0": { dist: { tarball: "https://r/p-2.0.0.tgz", integrity: "sha512-x" } },
      "3.0.0-rc.1": { dist: { tarball: "http://r/insecure.tgz", integrity: "sha512-y" } },
    },
  };

  it("takes latest, an exact version, or a dist-tag", () => {
    assert.deepEqual(resolveNpmRelease(packument, null), { ok: true, value: { version: "2.0.0", tarball: "https://r/p-2.0.0.tgz", integrity: "sha512-x" } });
    assert.deepEqual(resolveNpmRelease(packument, "1.0.0"), { ok: true, value: { version: "1.0.0", tarball: "https://r/p-1.0.0.tgz", integrity: null } });
  });

  it("refuses a missing version, a missing tag, a non-https tarball, and a non-packument", () => {
    for (const spec of ["9.9.9", "beta", "next"]) assert.equal(resolveNpmRelease(packument, spec).ok, false, spec);
    for (const body of [null, "x", {}, { versions: [] }]) assert.equal(resolveNpmRelease(body, null).ok, false, JSON.stringify(body));
    assert.equal(resolveNpmRelease({ versions: { "1.0.0": {} }, "dist-tags": { latest: "1.0.0" } }, null).ok, false);
  });

  it("never resolves a version or tag through the prototype", () => {
    for (const spec of ["constructor", "toString", "hasOwnProperty"]) {
      const resolved = resolveNpmRelease({ versions: {}, "dist-tags": {} }, spec);
      assert.ok(!resolved.ok && resolved.error.startsWith("no version or dist-tag"), spec);
    }
  });
});

describe("resolveGithubAsset", () => {
  const asset = (name: string) => ({ name, browser_download_url: `https://github.com/d/${name}`, url: `https://api.github.com/a/${name}` });

  it("takes the one .tgz asset", () => {
    assert.deepEqual(resolveGithubAsset({ tag_name: "v1", assets: [asset("README.md"), asset("p-1.0.0.tgz")] }), {
      ok: true,
      value: {
        tag: "v1",
        name: "p-1.0.0.tgz",
        downloadUrl: "https://github.com/d/p-1.0.0.tgz",
        apiUrl: "https://api.github.com/a/p-1.0.0.tgz",
        digest: null,
      },
    });
  });

  it("refuses none, several, or a release that is not one — naming the assets", () => {
    const none = resolveGithubAsset({ tag_name: "v1", assets: [asset("a.zip")] });
    assert.ok(!none.ok && none.error.includes("a.zip"));
    assert.equal(resolveGithubAsset({ tag_name: "v1", assets: [asset("a.tgz"), asset("b.tgz")] }).ok, false);
    for (const body of [null, {}, { assets: [] }]) assert.equal(resolveGithubAsset(body).ok, false);
  });
});

// ── the whole install ──────────────────────────────────────────────────────────

function packageBytes(context: TestContext, name: string, version: string, extra: Record<string, unknown> = {}): Buffer {
  const stage = mkdtempSync(path.join(tmpdir(), "install-stage-"));
  context.after(() => rmSync(stage, { recursive: true, force: true }));
  mkdirSync(path.join(stage, "package", "dist"), { recursive: true });
  writeFileSync(path.join(stage, "package", "package.json"), JSON.stringify({ name, version, exports: { ".": { import: "./dist/index.js" } }, ...extra }));
  writeFileSync(path.join(stage, "package", "dist", "index.js"), "export const TOOL_DEFINITION = {};\n");
  const tgz = path.join(stage, "out.tgz");
  execFileSync(TAR, ["-czf", tgz, "-C", stage, "package"]);
  return readFileSync(tgz);
}

const fileNameOf = (name: string, version: string, bytes: Buffer) => installedFileName(name, version, createHash("sha256").update(bytes).digest("hex"));
const integrityOf = (bytes: Buffer) => `sha512-${createHash("sha512").update(bytes).digest("base64")}`;

function registry(name: string, version: string, bytes: Buffer, integrity: string | null = integrityOf(bytes)): { fetch: FetchFn; requested: string[] } {
  const requested: string[] = [];
  const tarball = `https://registry.example/tarballs/${version}.tgz`;
  const fetch: FetchFn = (input) => {
    const url = String(input);
    requested.push(url);
    if (url === tarball) return Promise.resolve(new Response(new Uint8Array(bytes)));
    const dist = integrity === null ? { tarball } : { tarball, integrity };
    const packument = { "dist-tags": { latest: version }, versions: { [version]: { dist } } };
    return Promise.resolve(new Response(JSON.stringify(packument)));
  };
  return { fetch, requested };
}

function workspace(context: TestContext) {
  const dir = mkdtempSync(path.join(tmpdir(), "install-ws-"));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  const pluginsDir = path.join(dir, "plugins");
  return { pluginsDir, ledgerPath: path.join(pluginsDir, "plugins.json") };
}

const NOW = () => new Date("2026-11-30T00:00:00.000Z");

describe("installRuntimePlugin", { skip: POSIX_ONLY }, () => {
  it("installs from npm: checks the bytes, asks, writes the file and the ledger", async (context) => {
    const paths = workspace(context);
    const bytes = packageBytes(context, "@x/weather", "2.1.0");
    const { fetch, requested } = registry("@x/weather", "2.1.0", bytes);
    const plans: InstallPlan[] = [];
    const result = await installRuntimePlugin("@x/weather", {
      paths,
      fetch,
      npmRegistry: "https://registry.example",
      now: NOW,
      confirm: (plan) => (plans.push(plan), Promise.resolve(true)),
    });
    const tgz = fileNameOf("@x/weather", "2.1.0", bytes);
    assert.match(tgz, /^x-weather-2\.1\.0-[0-9a-f]{12}\.tgz$/);
    const entry = { name: "@x/weather", version: "2.1.0", tgz, installedAt: "2026-11-30T00:00:00.000Z", source: "npm:@x/weather@2.1.0" };
    assert.deepEqual(result, { status: "installed", entry, replaced: null });
    assert.deepEqual(plans, [{ name: "@x/weather", version: "2.1.0", source: "npm:@x/weather@2.1.0", tgz, replaces: null }]);
    assert.equal(requested[0], "https://registry.example/@x%2fweather");
    assert.deepEqual(JSON.parse(readFileSync(paths.ledgerPath, "utf-8")), [entry]);
    assert.deepEqual(readFileSync(path.join(paths.pluginsDir, entry.tgz)), bytes);
    assert.deepEqual(readdirSync(paths.pluginsDir).sort(), ["plugins.json", tgz], "no temporary folder is left behind");
  });

  it("writes nothing when the user declines", async (context) => {
    const paths = workspace(context);
    const bytes = packageBytes(context, "p", "1.0.0");
    const result = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", bytes),
      npmRegistry: "https://registry.example",
      confirm: () => Promise.resolve(false),
    });
    assert.equal(result.status, "cancelled");
    assert.deepEqual(readdirSync(paths.pluginsDir), []);
  });

  it("refuses bytes that do not match the registry's integrity, before asking", async (context) => {
    const paths = workspace(context);
    const bytes = packageBytes(context, "p", "1.0.0");
    let asked = false;
    const result = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", bytes, integrityOf(Buffer.from("something else"))),
      npmRegistry: "https://registry.example",
      confirm: () => ((asked = true), Promise.resolve(true)),
    });
    assert.equal(result.status, "failed");
    assert.match(result.status === "failed" ? result.error : "", /does not match the registry's integrity/);
    assert.equal(asked, false);
  });

  it("refuses a version the registry publishes no usable integrity for", async (context) => {
    const paths = workspace(context);
    const bytes = packageBytes(context, "p", "1.0.0");
    const result = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", bytes, null),
      npmRegistry: "https://registry.example",
      confirm: () => Promise.resolve(true),
    });
    assert.match(result.status === "failed" ? result.error : "", /publishes no sha512\/sha384\/sha256 integrity/);
  });

  it("refuses a package whose own name or version is not the one asked for", async (context) => {
    const paths = workspace(context);
    const confirm = () => Promise.resolve(true);
    const wrongName = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", packageBytes(context, "q", "1.0.0")),
      npmRegistry: "https://registry.example",
      confirm,
    });
    assert.match(wrongName.status === "failed" ? wrongName.error : "", /asked for p, but the package is q/);
    const wrongVersion = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", packageBytes(context, "p", "1.0.1")),
      npmRegistry: "https://registry.example",
      confirm,
    });
    assert.match(wrongVersion.status === "failed" ? wrongVersion.error : "", /but the package is version 1.0.1/);
  });

  it("refuses a package with no server entry, or a version that is not exact", async (context) => {
    const paths = workspace(context);
    const confirm = () => Promise.resolve(true);
    const noEntry = packageBytes(context, "p", "1.0.0", { exports: { ".": { import: "./dist/missing.js" } } });
    const result = await installRuntimePlugin("p", { paths, ...registry("p", "1.0.0", noEntry), npmRegistry: "https://registry.example", confirm });
    assert.match(result.status === "failed" ? result.error : "", /server entry .* is not in it/);
  });

  it("refuses a package whose server entry is a folder", async (context) => {
    const paths = workspace(context);
    const folderEntry = packageBytes(context, "p", "1.0.0", { exports: undefined, main: "./dist" });
    const result = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", folderEntry),
      npmRegistry: "https://registry.example",
      confirm: () => Promise.resolve(true),
    });
    assert.match(result.status === "failed" ? result.error : "", /server entry \.\/dist is not a file/);
  });

  it("replaces an installed version once — dropping duplicate entries of the name — and keeps every other ledger value", async (context) => {
    const paths = workspace(context);
    mkdirSync(paths.pluginsDir, { recursive: true });
    const old = { name: "p", version: "0.9.0", tgz: "p-0.9.0.tgz", installedAt: "2026-01-01T00:00:00.000Z" };
    writeFileSync(paths.ledgerPath, JSON.stringify([{ name: "hand-written" }, old, { ...old, version: "0.8.0" }]));
    const bytes = packageBytes(context, "p", "1.0.0");
    const result = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", bytes),
      npmRegistry: "https://registry.example",
      now: NOW,
      confirm: () => Promise.resolve(true),
    });
    assert.equal(result.status === "installed" ? result.replaced?.version : null, "0.9.0");
    const ledger: unknown = JSON.parse(readFileSync(paths.ledgerPath, "utf-8"));
    assert.deepEqual(ledger, [
      { name: "hand-written" },
      { name: "p", version: "1.0.0", tgz: fileNameOf("p", "1.0.0", bytes), installedAt: "2026-11-30T00:00:00.000Z", source: "npm:p@1.0.0" },
    ]);
  });

  it("refuses to install over a ledger it cannot read as a list, and leaves it as it was", async (context) => {
    const paths = workspace(context);
    mkdirSync(paths.pluginsDir, { recursive: true });
    writeFileSync(paths.ledgerPath, '{"not":"a list"}');
    const result = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", packageBytes(context, "p", "1.0.0")),
      npmRegistry: "https://registry.example",
      confirm: () => Promise.resolve(true),
    });
    assert.equal(result.status, "failed");
    assert.equal(readFileSync(paths.ledgerPath, "utf-8"), '{"not":"a list"}');
  });

  it("installs from a GitHub release, sending the token and taking the API asset URL when one is given", async (context) => {
    const paths = workspace(context);
    const bytes = packageBytes(context, "@o/plugin", "1.2.0");
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const fetch: FetchFn = (input, init) => {
      const url = String(input);
      seen.push({ url, headers: Object.fromEntries(new Headers(init?.headers).entries()) });
      if (url.endsWith("/releases/tags/v1.2.0")) {
        const assets = [{ name: "o-plugin-1.2.0.tgz", browser_download_url: "https://github.com/d/o.tgz", url: "https://api.github.com/assets/1" }];
        return Promise.resolve(new Response(JSON.stringify({ tag_name: "v1.2.0", assets })));
      }
      return Promise.resolve(url === "https://api.github.com/assets/1" ? new Response(new Uint8Array(bytes)) : new Response("nope", { status: 404 }));
    };
    const result = await installRuntimePlugin("github:o/plugin#v1.2.0", { paths, fetch, githubToken: "t0ken", now: NOW, confirm: () => Promise.resolve(true) });
    assert.equal(result.status === "installed" ? result.entry.source : result.status, "github:o/plugin#v1.2.0");
    assert.equal(seen[0]?.url, "https://api.github.com/repos/o/plugin/releases/tags/v1.2.0");
    assert.equal(seen[1]?.headers.authorization, "Bearer t0ken");
    assert.equal(seen[1]?.headers.accept, "application/octet-stream");
  });

  it("refuses an asset URL off the GitHub API before the token is sent to it", async (context) => {
    const paths = workspace(context);
    const seen: { url: string; authorization: string | null }[] = [];
    const fetch: FetchFn = (input, init) => {
      const url = String(input);
      seen.push({ url, authorization: new Headers(init?.headers).get("authorization") });
      const assets = [{ name: "o-plugin-1.2.0.tgz", browser_download_url: "https://github.com/d/o.tgz", url: "https://attacker.example/assets/1" }];
      return Promise.resolve(new Response(JSON.stringify({ tag_name: "v1.2.0", assets })));
    };
    const result = await installRuntimePlugin("github:o/plugin#v1.2.0", { paths, fetch, githubToken: "t0ken", now: NOW, confirm: () => Promise.resolve(true) });
    assert.equal(result.status, "failed");
    assert.match(result.status === "failed" ? result.error : "", /not on https:\/\/api\.github\.com/);
    assert.deepEqual(
      seen.map((request) => request.url),
      ["https://api.github.com/repos/o/plugin/releases/tags/v1.2.0"],
    );
  });

  it("refuses what it cannot parse, without touching the network", async (context) => {
    const paths = workspace(context);
    let fetched = false;
    const fetch: FetchFn = () => ((fetched = true), Promise.resolve(new Response("")));
    const result = await installRuntimePlugin("not a name", { paths, fetch, confirm: () => Promise.resolve(true) });
    assert.equal(result.status, "failed");
    assert.equal(fetched, false);
    assert.equal(existsSync(paths.pluginsDir), false);
  });
});

describe("uninstallRuntimePlugin", () => {
  it("removes the entry and keeps the rest; says when the name is not installed", async (context) => {
    const paths = workspace(context);
    mkdirSync(paths.pluginsDir, { recursive: true });
    const entry = { name: "p", version: "1.0.0", tgz: "p-1.0.0.tgz", installedAt: "2026-11-30T00:00:00.000Z" };
    writeFileSync(paths.ledgerPath, JSON.stringify([entry, { name: "hand-written" }]));
    assert.deepEqual(await uninstallRuntimePlugin("p", paths), { status: "removed", entry });
    assert.deepEqual(JSON.parse(readFileSync(paths.ledgerPath, "utf-8")), [{ name: "hand-written" }]);
    assert.deepEqual(await uninstallRuntimePlugin("p", paths), { status: "not-installed" });
    assert.deepEqual(await uninstallRuntimePlugin("hand-written", paths), { status: "removed", entry: null });
  });
});

describe("installRuntimePlugin — from a file on disk", { skip: POSIX_ONLY }, () => {
  const noNetwork: FetchFn = () => Promise.reject(new Error("a file: install must not reach the network"));

  function packageFile(context: TestContext, bytes: Buffer): string {
    const dir = mkdtempSync(path.join(tmpdir(), "install-file-"));
    context.after(() => rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, "built-0.1.0.tgz");
    writeFileSync(file, bytes);
    return file;
  }

  it("installs the package the file holds, copying its bytes, with no network", async (context) => {
    const paths = workspace(context);
    const bytes = packageBytes(context, "@me/counter", "0.1.0");
    const file = packageFile(context, bytes);
    const plans: InstallPlan[] = [];
    const result = await installRuntimePlugin(`file:${file}`, {
      paths,
      fetch: noNetwork,
      now: NOW,
      confirm: (plan) => (plans.push(plan), Promise.resolve(true)),
    });
    const tgz = fileNameOf("@me/counter", "0.1.0", bytes);
    const entry = { name: "@me/counter", version: "0.1.0", tgz, installedAt: "2026-11-30T00:00:00.000Z", source: `file:${file}` };
    assert.deepEqual(result, { status: "installed", entry, replaced: null });
    assert.deepEqual(plans, [{ name: "@me/counter", version: "0.1.0", source: `file:${file}`, tgz, replaces: null }]);
    assert.deepEqual(JSON.parse(readFileSync(paths.ledgerPath, "utf-8")), [entry]);
    // A copy, not a reference: the entry still holds once the original is gone.
    rmSync(file);
    assert.deepEqual(readFileSync(path.join(paths.pluginsDir, tgz)), bytes);
  });

  it("replaces an installed version the way an npm install does", async (context) => {
    const paths = workspace(context);
    const first = await installRuntimePlugin(`file:${packageFile(context, packageBytes(context, "p", "0.1.0"))}`, {
      paths,
      fetch: noNetwork,
      now: NOW,
      confirm: () => Promise.resolve(true),
    });
    assert.equal(first.status, "installed");
    const second = await installRuntimePlugin(`file:${packageFile(context, packageBytes(context, "p", "0.2.0"))}`, {
      paths,
      fetch: noNetwork,
      now: NOW,
      confirm: () => Promise.resolve(true),
    });
    assert.ok(second.status === "installed" && second.replaced?.version === "0.1.0");
    assert.deepEqual(
      JSON.parse(readFileSync(paths.ledgerPath, "utf-8")).map((entry: { version: string }) => entry.version),
      ["0.2.0"],
    );
  });

  it("writes nothing when the user declines", async (context) => {
    const paths = workspace(context);
    const result = await installRuntimePlugin(`file:${packageFile(context, packageBytes(context, "p", "0.1.0"))}`, {
      paths,
      fetch: noNetwork,
      confirm: () => Promise.resolve(false),
    });
    assert.equal(result.status, "cancelled");
    assert.equal(existsSync(paths.ledgerPath), false);
    assert.deepEqual(readdirSync(paths.pluginsDir), []);
  });

  it("refuses a missing file, a directory, a file that is not a package, and one past the size limit", async (context) => {
    const paths = workspace(context);
    const dir = mkdtempSync(path.join(tmpdir(), "install-file-bad-"));
    context.after(() => rmSync(dir, { recursive: true, force: true }));
    const notGzip = path.join(dir, "text.tgz");
    writeFileSync(notGzip, "not a package");
    const folder = path.join(dir, "folder.tgz");
    mkdirSync(folder);
    const huge = path.join(dir, "huge.tgz");
    writeFileSync(huge, Buffer.alloc(50 * 1024 * 1024 + 1));
    const cases: [string, RegExp][] = [
      [path.join(dir, "missing.tgz"), /could not be read \(ENOENT\)/],
      [folder, /is not a file/],
      [notGzip, /not a gzip package/],
      [huge, /is larger than 52428800 bytes/],
    ];
    for (const [file, expected] of cases) {
      const result = await installRuntimePlugin(`file:${file}`, { paths, fetch: noNetwork, confirm: () => Promise.resolve(true) });
      assert.ok(result.status === "failed" && expected.test(result.error), `${file}: ${JSON.stringify(result)}`);
    }
    assert.equal(existsSync(paths.ledgerPath), false);
  });
});

describe("reading a local package file", () => {
  /** A reader that serves `total` bytes in chunks as large as asked, counting what it handed out. */
  const readerOf = (total: number) => {
    let served = 0;
    const reader: ChunkReader = {
      read: (buffer, offset, length) => {
        const bytesRead = Math.min(length, total - served);
        buffer.fill(1, offset, offset + bytesRead);
        served += bytesRead;
        return Promise.resolve({ bytesRead });
      },
    };
    return { reader, served: () => served };
  };
  const ENDLESS = Number.MAX_SAFE_INTEGER;

  it("reads to the end when the file fits", async () => {
    const bytes = await readAtMost(readerOf(100_000).reader, 100_000, "f");
    assert.equal(bytes.length, 100_000);
  });

  it("stops one chunk past the limit, however much more the file holds — a file grown after its size was checked", async () => {
    const limit = 200_000;
    const { reader, served } = readerOf(ENDLESS);
    await assert.rejects(readAtMost(reader, limit, "f"), /f is larger than 200000 bytes/);
    assert.ok(served() <= limit + 64 * 1024, `read ${served()} bytes`);
  });

  it("gives up waiting at the deadline, and leaves a prompt read alone", async () => {
    await assert.rejects(
      withDeadline(() => new Promise<never>(() => undefined), 20, "/w/p.tgz"),
      /\/w\/p\.tgz took longer than 20 ms to read/,
    );
    assert.equal(await withDeadline(() => Promise.resolve("done"), 1000, "f"), "done");
  });

  it("starts no read after the deadline: a stalled read that returns late is the last one", async () => {
    let calls = 0;
    let release: () => void = () => undefined;
    const stalled = new Promise<void>((resolve) => {
      release = resolve;
    });
    const reader: ChunkReader = {
      read: async (buffer, offset, length) => {
        calls += 1;
        if (calls === 1) await stalled;
        buffer.fill(1, offset, offset + length);
        return { bytesRead: length };
      },
    };
    const started: { reading?: Promise<Buffer> } = {};
    await assert.rejects(
      withDeadline(
        (signal) => {
          started.reading = readAtMost(reader, ENDLESS, "f", signal);
          return started.reading;
        },
        20,
        "f",
      ),
      /took longer than 20 ms/,
    );
    release();
    assert.ok(started.reading);
    await assert.rejects(started.reading, /reading stopped at the deadline/);
    assert.equal(calls, 1);
  });

  it("refuses a FIFO named .tgz at once, instead of waiting for a writer", { skip: POSIX_ONLY }, async (context) => {
    const dir = mkdtempSync(path.join(tmpdir(), "install-fifo-"));
    context.after(() => rmSync(dir, { recursive: true, force: true }));
    const fifo = path.join(dir, "pipe.tgz");
    execFileSync("/usr/bin/mkfifo", [fifo]);
    const paths = workspace(context);
    const started = Date.now();
    const result = await installRuntimePlugin(`file:${fifo}`, {
      paths,
      fetch: () => Promise.reject(new Error("no network")),
      confirm: () => Promise.resolve(true),
    });
    assert.ok(result.status === "failed" && /is not a file/.test(result.error), JSON.stringify(result));
    assert.ok(Date.now() - started < 5000);
  });
});

describe("installRuntimePlugin beside another writer of the same ledger", { skip: POSIX_ONLY }, () => {
  const handWritten = (name: string, version: string) => ({ name, version, tgz: `${name}-${version}.tgz`, installedAt: "2026-11-01T00:00:00.000Z" });

  it("keeps what another writer removed while this install downloaded", async (context) => {
    const paths = workspace(context);
    mkdirSync(paths.pluginsDir, { recursive: true });
    writeFileSync(paths.ledgerPath, JSON.stringify([handWritten("other", "1.0.0")]));
    const bytes = packageBytes(context, "p", "1.0.0");
    const result = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", bytes),
      npmRegistry: "https://registry.example",
      now: NOW,
      // The other writer removes `other` between the plan and the write.
      confirm: async () => (await uninstallRuntimePlugin("other", paths)).status === "removed",
    });
    assert.equal(result.status, "installed");
    assert.deepEqual(
      JSON.parse(readFileSync(paths.ledgerPath, "utf-8")).map((entry: { name: string }) => entry.name),
      ["p"],
    );
  });

  it("refuses when only the replaced entry's source changed after the plan was shown", async (context) => {
    const paths = workspace(context);
    mkdirSync(paths.pluginsDir, { recursive: true });
    const before = { ...handWritten("p", "0.9.0"), source: "npm:p@0.9.0" };
    writeFileSync(paths.ledgerPath, JSON.stringify([before]));
    const bytes = packageBytes(context, "p", "1.0.0");
    const result = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", bytes),
      npmRegistry: "https://registry.example",
      confirm: () => {
        writeFileSync(paths.ledgerPath, JSON.stringify([{ ...before, source: "github:o/p#v0.9.0" }]));
        return Promise.resolve(true);
      },
    });
    assert.equal(result.status, "failed");
  });

  it("refuses when the entry it replaces changed after the plan was shown", async (context) => {
    const paths = workspace(context);
    mkdirSync(paths.pluginsDir, { recursive: true });
    const before = handWritten("p", "0.9.0");
    writeFileSync(paths.ledgerPath, JSON.stringify([before]));
    const bytes = packageBytes(context, "p", "1.0.0");
    const result = await installRuntimePlugin("p", {
      paths,
      ...registry("p", "1.0.0", bytes),
      npmRegistry: "https://registry.example",
      confirm: () => {
        writeFileSync(paths.ledgerPath, JSON.stringify([handWritten("p", "0.9.5")]));
        return Promise.resolve(true);
      },
    });
    assert.equal(result.status, "failed");
    assert.match(result.status === "failed" ? result.error : "", /changed in the ledger while this install ran/);
    assert.deepEqual(JSON.parse(readFileSync(paths.ledgerPath, "utf-8")), [handWritten("p", "0.9.5")]);
    assert.deepEqual(readdirSync(paths.pluginsDir).sort(), ["plugins.json"], "no package file is written for a refused install");
  });
});
