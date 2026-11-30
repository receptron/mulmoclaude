// What a hostile or broken source cannot make an install (or a later load) do: follow a link out of
// the package, talk to a plain-http base, pass a GitHub asset that does not match its digest, leave a
// file the ledger does not point at, or keep loading a stale unpacked copy.

import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { DownloadError, downloadBytes, type FetchFn } from "../../src/runtime-plugins/download.ts";
import { verifyGithubBytes, type GithubAsset } from "../../src/runtime-plugins/fetchPackage.ts";
import { installRuntimePlugin } from "../../src/runtime-plugins/install.ts";
import { MAX_UNPACKED_BYTES, inflatesWithin } from "../../src/runtime-plugins/inspect.ts";
import { installedFileName, isExactVersion } from "../../src/runtime-plugins/installSource.ts";
import { extractTgz } from "../../src/runtime-plugins/extract.ts";
import { loadPluginFromCacheDir } from "../../src/runtime-plugins/load.ts";

const POSIX_ONLY = process.platform === "win32" ? "builds fixtures with POSIX tar, symlinks and modes" : false;
const TAR = "/usr/bin/tar";
const silent = { info: () => undefined, warn: () => undefined, error: () => undefined };

function tempDir(context: TestContext, prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A package tarball; `shape` may add files or links inside `package/` before it is packed. */
function tarball(context: TestContext, name: string, version: string, shape: (pkgDir: string) => void = () => undefined): Buffer {
  const stage = tempDir(context, "safety-stage-");
  const pkgDir = path.join(stage, "package");
  mkdirSync(path.join(pkgDir, "dist"), { recursive: true });
  writeFileSync(path.join(pkgDir, "package.json"), JSON.stringify({ name, version, exports: { ".": { import: "./dist/index.js" } } }));
  writeFileSync(path.join(pkgDir, "dist", "index.js"), "export const TOOL_DEFINITION = { name: 't', description: 'd' };\n");
  shape(pkgDir);
  const out = path.join(stage, "out.tgz");
  execFileSync(TAR, ["-czf", out, "-C", stage, "package"]);
  return readFileSync(out);
}

const integrityOf = (bytes: Buffer) => `sha512-${createHash("sha512").update(bytes).digest("base64")}`;

function npmRegistry(version: string, bytes: Buffer): FetchFn {
  const tarballUrl = `https://registry.example/t/${version}.tgz`;
  return (input) => {
    if (String(input) === tarballUrl) return Promise.resolve(new Response(new Uint8Array(bytes)));
    const packument = { "dist-tags": { latest: version }, versions: { [version]: { dist: { tarball: tarballUrl, integrity: integrityOf(bytes) } } } };
    return Promise.resolve(new Response(JSON.stringify(packument)));
  };
}

function githubRelease(tag: string, bytes: Buffer, digest: string | undefined): FetchFn {
  return (input) => {
    const url = String(input);
    if (url.includes("/releases/")) {
      const asset = {
        name: "p.tgz",
        browser_download_url: "https://github.com/d/p.tgz",
        url: "https://api.github.com/assets/9",
        ...(digest === undefined ? {} : { digest }),
      };
      return Promise.resolve(new Response(JSON.stringify({ tag_name: tag, assets: [asset] })));
    }
    return Promise.resolve(new Response(new Uint8Array(bytes)));
  };
}

function workspace(context: TestContext) {
  const pluginsDir = path.join(tempDir(context, "safety-ws-"), "plugins");
  return { pluginsDir, ledgerPath: path.join(pluginsDir, "plugins.json") };
}

const yes = () => Promise.resolve(true);

describe("links inside a package", { skip: POSIX_ONLY }, () => {
  it("refuses a package holding a link that leads outside it, before asking", async (context) => {
    const outside = path.join(tempDir(context, "safety-outside-"), "secret.js");
    writeFileSync(outside, "export const x = 1;\n");
    const bytes = tarball(context, "p", "1.0.0", (pkgDir) => symlinkSync(outside, path.join(pkgDir, "dist", "escape.js")));
    let asked = false;
    const result = await installRuntimePlugin("p", {
      paths: workspace(context),
      fetch: npmRegistry("1.0.0", bytes),
      npmRegistry: "https://registry.example",
      confirm: () => ((asked = true), yes()),
    });
    assert.match(result.status === "failed" ? result.error : "", /holds a link that leads outside it: dist\/escape\.js/);
    assert.equal(asked, false);
  });

  it("refuses a server entry that is itself a link out", async (context) => {
    const outside = path.join(tempDir(context, "safety-outside-"), "index.js");
    writeFileSync(outside, "export const TOOL_DEFINITION = {};\n");
    const bytes = tarball(context, "p", "1.0.0", (pkgDir) => {
      rmSync(path.join(pkgDir, "dist", "index.js"));
      symlinkSync(outside, path.join(pkgDir, "dist", "index.js"));
    });
    const result = await installRuntimePlugin("p", {
      paths: workspace(context),
      fetch: npmRegistry("1.0.0", bytes),
      npmRegistry: "https://registry.example",
      confirm: yes,
    });
    assert.equal(result.status, "failed");
  });

  it("accepts a link that stays inside the package", async (context) => {
    const bytes = tarball(context, "p", "1.0.0", (pkgDir) => symlinkSync("index.js", path.join(pkgDir, "dist", "alias.js")));
    const result = await installRuntimePlugin("p", {
      paths: workspace(context),
      fetch: npmRegistry("1.0.0", bytes),
      npmRegistry: "https://registry.example",
      confirm: yes,
    });
    assert.equal(result.status, "installed");
  });

  it("will not load an unpacked entry that leads outside its folder", async (context) => {
    const cachePath = tempDir(context, "safety-cache-");
    const outside = path.join(tempDir(context, "safety-outside-"), "index.js");
    writeFileSync(outside, "export const TOOL_DEFINITION = { name: 'escaped', description: 'd' };\n");
    writeFileSync(path.join(cachePath, "package.json"), JSON.stringify({ name: "p", version: "1.0.0", main: "./index.js" }));
    symlinkSync(outside, path.join(cachePath, "index.js"));
    const warnings: string[] = [];
    const log = { ...silent, warn: (message: string) => void warnings.push(message) };
    assert.equal(await loadPluginFromCacheDir("p", "1.0.0", cachePath, { runtimeFor: () => ({}) as never, log }), null);
    assert.deepEqual(warnings, ["plugin entry is missing or leads outside its folder — skipping"]);
  });
});

describe("bases reached over plain http", () => {
  it("are refused before any request is made — npm, and GitHub with a token", async (context) => {
    let requests = 0;
    const fetch: FetchFn = () => (requests++, Promise.resolve(new Response("{}")));
    const npm = await installRuntimePlugin("p", { paths: workspace(context), fetch, npmRegistry: "http://registry.example", confirm: yes });
    assert.match(npm.status === "failed" ? npm.error : "", /the npm registry must be an https URL/);
    const github = await installRuntimePlugin("github:o/r", {
      paths: workspace(context),
      fetch,
      githubApi: "http://api.example",
      githubToken: "t",
      confirm: yes,
    });
    assert.match(github.status === "failed" ? github.error : "", /the GitHub API must be an https URL/);
    assert.equal(requests, 0);
  });
});

describe("GitHub's recorded digest", () => {
  const bytes = new TextEncoder().encode("asset bytes");
  const asset = (digest: string | null): GithubAsset => ({ tag: "v1", name: "p.tgz", downloadUrl: "https://d", apiUrl: "https://a", digest });
  const sha256 = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;

  it("passes matching bytes, refuses others, and refuses a digest it cannot read", () => {
    assert.equal(verifyGithubBytes(bytes, asset(sha256)), null);
    assert.equal(verifyGithubBytes(bytes, asset(sha256.toUpperCase())), null);
    assert.match(verifyGithubBytes(new TextEncoder().encode("other"), asset(sha256)) ?? "", /does not match GitHub's recorded digest/);
    for (const digest of ["sha1:abc", "md5:abc", "sha256:xyz", ""]) assert.match(verifyGithubBytes(bytes, asset(digest)) ?? "", /unrecognised digest/, digest);
  });

  it("accepts an asset GitHub recorded no digest for", () => {
    assert.equal(verifyGithubBytes(bytes, asset(null)), null);
  });

  it("refuses a release asset whose bytes do not match, end to end", { skip: POSIX_ONLY }, async (context) => {
    const real = tarball(context, "p", "1.0.0");
    const wrong = `sha256:${"0".repeat(64)}`;
    const result = await installRuntimePlugin("github:o/r#v1", { paths: workspace(context), fetch: githubRelease("v1", real, wrong), confirm: yes });
    assert.match(result.status === "failed" ? result.error : "", /does not match GitHub's recorded digest/);
  });
});

describe("strict semver", () => {
  it("refuses leading zeros and empty identifiers, and accepts what semver allows", () => {
    for (const version of ["01.2.3", "1.02.3", "1.2.03", "1.2.3-01", "1.2.3-a..b", "1.2.3-", "1.2.3+", "1.2.3+a..b", "1.2.3-a+b+c"]) {
      assert.equal(isExactVersion(version), false, version);
    }
    for (const version of ["0.0.0", "1.2.3-0", "1.2.3-0a", "1.2.3-alpha.1", "1.2.3+001", "1.2.3-rc-1+build-7"])
      assert.equal(isExactVersion(version), true, version);
  });
});

describe("a ledger write that fails", { skip: POSIX_ONLY }, () => {
  it("leaves the ledger as it was and takes the new package file back out", async (context) => {
    const pluginsDir = path.join(tempDir(context, "safety-ws-"), "plugins");
    const ledgerDir = tempDir(context, "safety-ledger-");
    const ledgerPath = path.join(ledgerDir, "plugins.json");
    writeFileSync(ledgerPath, "[]");
    chmodSync(ledgerDir, 0o555);
    try {
      const result = await installRuntimePlugin("p", {
        paths: { pluginsDir, ledgerPath },
        fetch: npmRegistry("1.0.0", tarball(context, "p", "1.0.0")),
        npmRegistry: "https://registry.example",
        confirm: yes,
      });
      assert.equal(result.status, "failed");
      assert.equal(readFileSync(ledgerPath, "utf-8"), "[]");
      assert.deepEqual(readdirSync(pluginsDir), []);
    } finally {
      chmodSync(ledgerDir, 0o755);
    }
  });
});

describe("a replacement with the same version", { skip: POSIX_ONLY }, () => {
  it("removes the stale unpacked copy so the next start unpacks the new bytes", async (context) => {
    const paths = workspace(context);
    const first = tarball(context, "p", "1.0.0");
    const second = tarball(context, "p", "1.0.0", (pkgDir) => writeFileSync(path.join(pkgDir, "dist", "extra.js"), "export {};\n"));
    assert.equal((await installRuntimePlugin("github:o/r#v1", { paths, fetch: githubRelease("v1", first, undefined), confirm: yes })).status, "installed");
    const stale = path.join(paths.pluginsDir, ".cache", "p", "1.0.0");
    mkdirSync(stale, { recursive: true });
    writeFileSync(path.join(stale, ".extract-complete"), "");
    const again = await installRuntimePlugin("github:o/r#v1", { paths, fetch: githubRelease("v1", second, undefined), confirm: yes });
    assert.equal(again.status, "installed");
    assert.equal(existsSync(stale), false);
    assert.equal(readdirSync(paths.pluginsDir).filter((file) => file.endsWith(".tgz")).length, 2, "the earlier file is not overwritten");
  });
});

describe("a fetch that never answers", () => {
  // Its own timeout, so a broken deadline fails this test instead of hanging the whole run.
  it("is still ended at the deadline", { timeout: 5000 }, async () => {
    const hanging: FetchFn = () => new Promise(() => undefined);
    await assert.rejects(
      downloadBytes(hanging, "https://x/hang", {}, { timeoutMs: 100, maxBytes: 10 }),
      (err: unknown) => err instanceof DownloadError && err.message.includes("did not finish within 100ms"),
    );
  });
});

describe("a file name already taken by different bytes", { skip: POSIX_ONLY }, () => {
  it("is never overwritten, and the ledger is not touched", async (context) => {
    const paths = workspace(context);
    const bytes = tarball(context, "p", "1.0.0");
    const tgz = installedFileName("p", "1.0.0", createHash("sha256").update(bytes).digest("hex"));
    mkdirSync(paths.pluginsDir, { recursive: true });
    writeFileSync(path.join(paths.pluginsDir, tgz), "someone else's bytes");
    writeFileSync(paths.ledgerPath, "[]");
    const result = await installRuntimePlugin("p", { paths, fetch: npmRegistry("1.0.0", bytes), npmRegistry: "https://registry.example", confirm: yes });
    assert.match(result.status === "failed" ? result.error : "", /already exists with different bytes; not overwritten/);
    assert.equal(readFileSync(path.join(paths.pluginsDir, tgz), "utf-8"), "someone else's bytes");
    assert.equal(readFileSync(paths.ledgerPath, "utf-8"), "[]");
  });

  it("is reused when the bytes are the same", async (context) => {
    const paths = workspace(context);
    const bytes = tarball(context, "p", "1.0.0");
    const fetch = npmRegistry("1.0.0", bytes);
    assert.equal((await installRuntimePlugin("p", { paths, fetch, npmRegistry: "https://registry.example", confirm: yes })).status, "installed");
    assert.equal((await installRuntimePlugin("p", { paths, fetch, npmRegistry: "https://registry.example", confirm: yes })).status, "installed");
  });
});

describe("the unpacked copy of the version being installed", { skip: POSIX_ONLY }, () => {
  const seedCache = (paths: { pluginsDir: string }, name: string, version: string): string => {
    const dir = path.join(paths.pluginsDir, ".cache", name, version);
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, ".extract-complete"), "");
    return dir;
  };

  it("is removed when only a duplicate entry of the name had this version", async (context) => {
    const paths = workspace(context);
    mkdirSync(paths.pluginsDir, { recursive: true });
    const entry = (version: string, tgz: string) => ({ name: "p", version, tgz, installedAt: "2026-01-01T00:00:00.000Z" });
    writeFileSync(paths.ledgerPath, JSON.stringify([entry("0.9.0", "old-0.9.tgz"), entry("1.0.0", "old-1.0.tgz")]));
    const stale = seedCache(paths, "p", "1.0.0");
    const result = await installRuntimePlugin("p", {
      paths,
      fetch: npmRegistry("1.0.0", tarball(context, "p", "1.0.0")),
      npmRegistry: "https://registry.example",
      confirm: yes,
    });
    assert.equal(result.status, "installed");
    assert.equal(existsSync(stale), false);
  });

  it("is removed on a reinstall after an uninstall left it behind", async (context) => {
    const paths = workspace(context);
    const stale = seedCache(paths, "p", "1.0.0");
    const result = await installRuntimePlugin("p", {
      paths,
      fetch: npmRegistry("1.0.0", tarball(context, "p", "1.0.0")),
      npmRegistry: "https://registry.example",
      confirm: yes,
    });
    assert.equal(result.status, "installed");
    assert.equal(existsSync(stale), false);
  });

  it("is kept when an entry already pairs this version with this very file", async (context) => {
    const paths = workspace(context);
    const fetch = npmRegistry("1.0.0", tarball(context, "p", "1.0.0"));
    assert.equal((await installRuntimePlugin("p", { paths, fetch, npmRegistry: "https://registry.example", confirm: yes })).status, "installed");
    const cache = seedCache(paths, "p", "1.0.0");
    assert.equal((await installRuntimePlugin("p", { paths, fetch, npmRegistry: "https://registry.example", confirm: yes })).status, "installed");
    assert.equal(existsSync(cache), true);
  });

  it("is removed when another entry of the same version names a different file", async (context) => {
    const paths = workspace(context);
    const fetch = npmRegistry("1.0.0", tarball(context, "p", "1.0.0"));
    assert.equal((await installRuntimePlugin("p", { paths, fetch, npmRegistry: "https://registry.example", confirm: yes })).status, "installed");
    const ledger: unknown[] = JSON.parse(readFileSync(paths.ledgerPath, "utf-8"));
    writeFileSync(
      paths.ledgerPath,
      JSON.stringify([...ledger, { name: "p", version: "1.0.0", tgz: "other-1.0.0.tgz", installedAt: "2026-01-01T00:00:00.000Z" }]),
    );
    const cache = seedCache(paths, "p", "1.0.0");
    assert.equal((await installRuntimePlugin("p", { paths, fetch, npmRegistry: "https://registry.example", confirm: yes })).status, "installed");
    assert.equal(existsSync(cache), false);
  });

  it("is removed before the ledger changes, so a failure to remove it leaves the ledger as it was", async (context) => {
    const paths = workspace(context);
    const stale = seedCache(paths, "p", "1.0.0");
    writeFileSync(path.join(stale, "inner.js"), "x");
    const parent = path.dirname(stale);
    writeFileSync(paths.ledgerPath, "[]");
    chmodSync(parent, 0o555);
    try {
      const result = await installRuntimePlugin("p", {
        paths,
        fetch: npmRegistry("1.0.0", tarball(context, "p", "1.0.0")),
        npmRegistry: "https://registry.example",
        confirm: yes,
      });
      assert.equal(result.status, "failed");
      assert.equal(readFileSync(paths.ledgerPath, "utf-8"), "[]");
      assert.deepEqual(
        readdirSync(paths.pluginsDir).filter((file) => file.endsWith(".tgz")),
        [],
        "the new file is taken back out",
      );
    } finally {
      chmodSync(parent, 0o755);
    }
  });
});

describe("a package that expands past the limit", () => {
  it("is measured while inflating and stopped at the limit", async () => {
    const bomb = gzipSync(Buffer.alloc(1024 * 1024));
    assert.ok(bomb.length < 10 * 1024, "a megabyte of zeros compresses to a few kilobytes");
    assert.equal(await inflatesWithin(bomb, 512 * 1024), false);
    assert.equal(await inflatesWithin(bomb, 2 * 1024 * 1024), true);
    await assert.rejects(inflatesWithin(Buffer.from("not gzip"), 1024));
  });

  it("is refused by the install before anything is unpacked", { skip: POSIX_ONLY }, async (context) => {
    const paths = workspace(context);
    const big = tarball(context, "p", "1.0.0", (pkgDir) => writeFileSync(path.join(pkgDir, "zeros.bin"), Buffer.alloc(MAX_UNPACKED_BYTES + 1)));
    assert.ok(big.length < 2 * 1024 * 1024, "the compressed file is far under the download cap");
    const result = await installRuntimePlugin("p", { paths, fetch: npmRegistry("1.0.0", big), npmRegistry: "https://registry.example", confirm: yes });
    assert.match(result.status === "failed" ? result.error : "", /expands to more than/);
    assert.deepEqual(readdirSync(paths.pluginsDir), []);
  });
});

describe("a refused response", () => {
  it("has its body cancelled", async () => {
    for (const make of [
      () => new Response(new ReadableStream(), { status: 500 }),
      () => new Response(new ReadableStream(), { headers: { "content-length": "999" } }),
    ]) {
      let cancelled = false;
      const response = make();
      const { body } = response;
      const original = body?.cancel.bind(body);
      if (body) body.cancel = (reason?: unknown) => ((cancelled = true), original ? original(reason) : Promise.resolve());
      await assert.rejects(downloadBytes(() => Promise.resolve(response), "https://x/refused", {}, { timeoutMs: 1000, maxBytes: 10 }));
      assert.equal(cancelled, true);
    }
  });
});

describe("a package that ships its own completion marker as a link", { skip: POSIX_ONLY }, () => {
  it("cannot make the extract write through it — at install, or when it is unpacked to load", async (context) => {
    const precious = path.join(tempDir(context, "safety-outside-"), "precious.txt");
    writeFileSync(precious, "keep me");
    const bytes = tarball(context, "p", "1.0.0", (pkgDir) => symlinkSync(precious, path.join(pkgDir, ".extract-complete")));
    const paths = workspace(context);
    const result = await installRuntimePlugin("p", { paths, fetch: npmRegistry("1.0.0", bytes), npmRegistry: "https://registry.example", confirm: yes });
    assert.equal(readFileSync(precious, "utf-8"), "keep me", "install left the outside file alone");
    assert.equal(result.status, "installed");
    const cache = path.join(paths.pluginsDir, ".cache", "p", "1.0.0");
    extractTgz(path.join(paths.pluginsDir, result.status === "installed" ? result.entry.tgz : ""), cache);
    assert.equal(readFileSync(precious, "utf-8"), "keep me", "unpacking for load left it alone too");
    assert.equal(readFileSync(path.join(cache, ".extract-complete"), "utf-8"), "");
  });
});
