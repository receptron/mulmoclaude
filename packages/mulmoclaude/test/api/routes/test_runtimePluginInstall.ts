// Settings → Installed plugins routes (#3703), served by a real Express app against a scratch
// workspace and a fake npm registry handing out real package bytes.

import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";

import type { FetchFn } from "@mulmoclaude/core/runtime-plugins";
import { createRuntimePluginInstallRouter, type InstalledPluginRouteDeps } from "../../../server/api/routes/runtime-plugin-install.js";
import { API_ROUTES } from "../../../src/config/apiRoutes.js";
import { FILE_SOURCE_REFUSED } from "../../../server/plugins/installedPluginRequests.js";

const POSIX_ONLY = process.platform === "win32" ? "builds the fixture tgz with POSIX tar" : false;
const TAR = "/usr/bin/tar";
const routes = API_ROUTES.plugins;

function scratch(context: TestContext, prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function packageBytes(context: TestContext, name: string, version: string): Buffer {
  const stage = scratch(context, "install-route-stage-");
  mkdirSync(path.join(stage, "package", "dist"), { recursive: true });
  writeFileSync(path.join(stage, "package", "package.json"), JSON.stringify({ name, version, exports: { ".": { import: "./dist/index.js" } } }));
  writeFileSync(path.join(stage, "package", "dist", "index.js"), "export const TOOL_DEFINITION = {};\n");
  const tgz = path.join(stage, "out.tgz");
  execFileSync(TAR, ["-czf", tgz, "-C", stage, "package"]);
  return readFileSync(tgz);
}

/** A registry answering every package request with `bytes` as its latest `version`. */
function registry(version: string, bytes: Buffer): FetchFn {
  const tarball = `https://registry.example/${version}.tgz`;
  const integrity = `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
  const packument = { "dist-tags": { latest: version }, versions: { [version]: { dist: { tarball, integrity } } } };
  return (input) => Promise.resolve(String(input) === tarball ? new Response(new Uint8Array(bytes)) : new Response(JSON.stringify(packument)));
}

interface Served {
  url: (route: string) => string;
  ledgerPath: string;
}

async function serve(context: TestContext, overrides: Partial<InstalledPluginRouteDeps> & Pick<InstalledPluginRouteDeps, "fetch">): Promise<Served> {
  const workspace = scratch(context, "install-route-ws-");
  const pluginsDir = path.join(workspace, "plugins");
  const ledgerPath = path.join(pluginsDir, "plugins.json");
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json());
  app.use(createRuntimePluginInstallRouter({ paths: { pluginsDir, ledgerPath }, loaded: () => [], githubToken: undefined, ...overrides }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  context.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("the test server has no port");
  return { url: (route) => `http://127.0.0.1:${address.port}${route}`, ledgerPath };
}

const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

describe("runtime plugin install routes", () => {
  it("lists an empty ledger, checks without writing, then installs exactly the checked plan", { skip: POSIX_ONLY }, async (context) => {
    const served = await serve(context, { fetch: registry("1.0.0", packageBytes(context, "x-plugin", "1.0.0")) });

    const empty = await (await fetch(served.url(routes.runtimeLedger))).json();
    assert.deepEqual(empty, { ledgerPath: served.ledgerPath, plugins: [] });

    const checked = await post(served.url(routes.runtimeInstallPlan), { source: "x-plugin" });
    assert.equal(checked.status, 200);
    const { plan } = await checked.json();
    assert.equal(plan.name, "x-plugin");
    assert.equal(existsSync(served.ledgerPath), false, "Check writes nothing");

    const installed = await post(served.url(routes.runtimeInstall), { source: "x-plugin", plan });
    assert.equal(installed.status, 200);
    const listed = await (await fetch(served.url(routes.runtimeLedger))).json();
    assert.deepEqual(
      listed.plugins.map((row: { name: string; version: string; toolName: string | null }) => [row.name, row.version, row.toolName]),
      [["x-plugin", "1.0.0", null]],
    );
  });

  it("refuses an install whose plan changed since Check with 409, and writes nothing", { skip: POSIX_ONLY }, async (context) => {
    const served = await serve(context, { fetch: registry("1.0.0", packageBytes(context, "x-plugin", "1.0.0")) });
    const { plan } = await (await post(served.url(routes.runtimeInstallPlan), { source: "x-plugin" })).json();
    const refused = await post(served.url(routes.runtimeInstall), { source: "x-plugin", plan: { ...plan, tgz: "something-else.tgz" } });
    assert.equal(refused.status, 409);
    assert.match((await refused.json()).error, /changed since it was checked/);
    assert.equal(existsSync(served.ledgerPath), false);
  });

  it("answers 409 while another change holds the lock", { skip: POSIX_ONLY }, async (context) => {
    const bytes = packageBytes(context, "x-plugin", "1.0.0");
    const gate: { open?: () => void; reached?: () => void } = {};
    const opened = new Promise<void>((resolve) => (gate.open = resolve));
    // Resolved once the first request is inside the lock: the download it waits on starts there.
    const reached = new Promise<void>((resolve) => (gate.reached = resolve));
    const slow = registry("1.0.0", bytes);
    const gatedRegistry: FetchFn = async (input, init) => {
      gate.reached?.();
      await opened;
      return slow(input, init);
    };
    const served = await serve(context, { fetch: gatedRegistry });
    const first = post(served.url(routes.runtimeInstallPlan), { source: "x-plugin" });
    try {
      await reached;
      const second = await post(served.url(routes.runtimeUninstall), { name: "x-plugin" });
      assert.equal(second.status, 409);
    } finally {
      // Opened on every path, so a failed assertion cannot leave the first request hanging the server close.
      gate.open?.();
    }
    assert.equal((await first).status, 200);
  });

  it("removes an entry, and answers 404 for one not in the ledger", { skip: POSIX_ONLY }, async (context) => {
    const served = await serve(context, { fetch: registry("1.0.0", packageBytes(context, "x-plugin", "1.0.0")) });
    const { plan } = await (await post(served.url(routes.runtimeInstallPlan), { source: "x-plugin" })).json();
    await post(served.url(routes.runtimeInstall), { source: "x-plugin", plan });
    assert.equal((await post(served.url(routes.runtimeUninstall), { name: "x-plugin" })).status, 200);
    assert.deepEqual(JSON.parse(readFileSync(served.ledgerPath, "utf8")), []);
    assert.equal((await post(served.url(routes.runtimeUninstall), { name: "x-plugin" })).status, 404);
  });

  it("refuses a file: source and a malformed body with 400", async (context) => {
    const served = await serve(context, { fetch: () => Promise.reject(new Error("must not download")) });
    const file = await post(served.url(routes.runtimeInstallPlan), { source: "file:/etc/passwd" });
    assert.equal(file.status, 400);
    assert.equal((await file.json()).error, FILE_SOURCE_REFUSED);
    assert.equal((await post(served.url(routes.runtimeInstall), { source: "x-plugin" })).status, 400);
  });

  it("adds the GITHUB_TOKEN hint to a GitHub 404 only when no token was set", async (context) => {
    const notFound: FetchFn = () => Promise.resolve(new Response("not found", { status: 404 }));
    const without = await serve(context, { fetch: notFound });
    const answer = await post(without.url(routes.runtimeInstallPlan), { source: "github:o/private" });
    assert.equal(answer.status, 422);
    assert.match((await answer.json()).error, /GITHUB_TOKEN.*before starting MulmoClaude/);
    const withToken = await serve(context, { fetch: notFound, githubToken: "t" });
    const quiet = await post(withToken.url(routes.runtimeInstallPlan), { source: "github:o/private" });
    assert.doesNotMatch((await quiet.json()).error, /GITHUB_TOKEN/);
  });
});
