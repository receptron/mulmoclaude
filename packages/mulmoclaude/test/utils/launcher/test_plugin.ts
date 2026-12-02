// Tests for `server/utils/launcher/plugin.mjs` — `mulmoclaude plugin` against a scratch workspace,
// with a real package file installed through @mulmoclaude/core.

import { describe, it, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";

import type { FetchFn } from "@mulmoclaude/core/runtime-plugins";
import { askYesNo, pathKind, runPluginCommand, workspaceFor, type PluginEffects } from "../../../server/utils/launcher/plugin.mjs";

const POSIX_ONLY = process.platform === "win32" ? "builds the fixture tgz with POSIX tar" : false;
const TAR = "/usr/bin/tar";
const SHORT_DEADLINE_MS = 20;

function scratch(context: TestContext, prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  context.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A minimal plugin package file, as `npm pack` would make it. */
function packageFile(context: TestContext, name: string, version: string): string {
  const stage = scratch(context, "plugin-stage-");
  mkdirSync(path.join(stage, "package", "dist"), { recursive: true });
  writeFileSync(path.join(stage, "package", "package.json"), JSON.stringify({ name, version, exports: { ".": { import: "./dist/index.js" } } }));
  writeFileSync(path.join(stage, "package", "dist", "index.js"), "export const TOOL_DEFINITION = {};\n");
  const tgz = path.join(stage, `${name}-${version}.tgz`);
  execFileSync(TAR, ["-czf", tgz, "-C", stage, "package"]);
  return tgz;
}

interface Recorded {
  effects: PluginEffects;
  out: string[];
  err: string[];
  fetched: string[];
  authorizations: (string | undefined)[];
  asked: string[];
}

const authorizationOf = (init: Parameters<FetchFn>[1]): string | undefined => new Headers(init?.headers).get("authorization") ?? undefined;

function effectsFor(workspace: string, cwd: string, overrides: Partial<PluginEffects> = {}): Recorded {
  const out: string[] = [];
  const err: string[] = [];
  const fetched: string[] = [];
  const authorizations: (string | undefined)[] = [];
  const asked: string[] = [];
  const fetch: FetchFn = (input, init) => {
    fetched.push(String(input));
    authorizations.push(authorizationOf(init));
    return Promise.resolve(new Response("not found", { status: 404 }));
  };
  const effects: PluginEffects = {
    fetch,
    ask: (question) => {
      asked.push(question);
      return Promise.resolve(true);
    },
    isTTY: false,
    env: { MULMOCLAUDE_WORKSPACE_PATH: workspace },
    cwd,
    pathKind,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    ...overrides,
  };
  return { effects, out, err, fetched, authorizations, asked };
}

const ledgerOf = (workspace: string): unknown => JSON.parse(readFileSync(path.join(workspace, "plugins", "plugins.json"), "utf8"));

describe("runPluginCommand", () => {
  it("adds a package file, lists it, and removes it", { skip: POSIX_ONLY }, async (context) => {
    const workspace = scratch(context, "plugin-ws-");
    const tgz = packageFile(context, "x-plugin", "1.0.0");
    const added = effectsFor(workspace, path.dirname(tgz));
    assert.equal(await runPluginCommand(["add", `./${path.basename(tgz)}`, "--yes"], added.effects), 0);
    assert.equal(added.out[0], `Ledger: ${path.join(workspace, "plugins", "plugins.json")}`);
    assert.ok(added.out.includes("Installed x-plugin@1.0.0."), added.out.join("\n"));
    assert.equal(added.fetched.length, 0);
    assert.deepEqual(added.asked, [], "--yes installs without asking");

    const listed = effectsFor(workspace, workspace);
    assert.equal(await runPluginCommand(["list"], listed.effects), 0);
    assert.match(listed.out[1] ?? "", /^x-plugin@1\.0\.0 {2}file:/);

    const removed = effectsFor(workspace, workspace);
    assert.equal(await runPluginCommand(["remove", "x-plugin"], removed.effects), 0);
    assert.deepEqual(ledgerOf(workspace), []);
  });

  it("installs nothing when the question is answered no", { skip: POSIX_ONLY }, async (context) => {
    const workspace = scratch(context, "plugin-ws-");
    const tgz = packageFile(context, "x-plugin", "1.0.0");
    const run = effectsFor(workspace, path.dirname(tgz), { isTTY: true, ask: () => Promise.resolve(false) });
    assert.equal(await runPluginCommand(["add", tgz], run.effects), 1);
    assert.ok(run.out.includes("Not installed."));
    assert.ok(
      run.out.some((line) => line.startsWith("About to install x-plugin@1.0.0")),
      "the plan is shown before the question",
    );
    const listed = effectsFor(workspace, workspace);
    await runPluginCommand(["list"], listed.effects);
    assert.equal(listed.out[1], "No plugins installed.");
  });

  it("refuses add with no terminal and no --yes, before any download", async (context) => {
    const workspace = scratch(context, "plugin-ws-");
    const run = effectsFor(workspace, workspace);
    assert.equal(await runPluginCommand(["add", "x-plugin"], run.effects), 2);
    assert.match(run.err[0] ?? "", /--yes/);
    assert.equal(run.fetched.length, 0);
  });

  it("refuses a folder, and bad arguments, with exit 2", async (context) => {
    const workspace = scratch(context, "plugin-ws-");
    const folder = effectsFor(workspace, workspace);
    assert.equal(await runPluginCommand(["add", "./", "--yes"], folder.effects), 2);
    assert.match(folder.err[0] ?? "", /npm pack/);
    const bad = effectsFor(workspace, workspace);
    assert.equal(await runPluginCommand(["frobnicate"], bad.effects), 2);
  });

  it("hints at GITHUB_TOKEN when a GitHub source 404s without one, and not with one", async (context) => {
    const workspace = scratch(context, "plugin-ws-");
    const without = effectsFor(workspace, workspace);
    assert.equal(await runPluginCommand(["add", "github:o/private", "--yes"], without.effects), 1);
    assert.ok(
      without.err.some((line) => line.includes("GITHUB_TOKEN")),
      without.err.join("\n"),
    );
    assert.ok(without.authorizations.length > 0 && without.authorizations.every((value) => value === undefined), "no token, no header");
    const withToken = effectsFor(workspace, workspace, { env: { MULMOCLAUDE_WORKSPACE_PATH: workspace, GITHUB_TOKEN: "t" } });
    await runPluginCommand(["add", "github:o/private", "--yes"], withToken.effects);
    assert.ok(!withToken.err.some((line) => line.includes("GITHUB_TOKEN")));
    assert.deepEqual(withToken.authorizations, ["Bearer t"], "the token reaches GitHub's API");
    assert.ok(![...withToken.out, ...withToken.err].some((line) => line.includes("Bearer t")), "the token is never printed");
  });
});

describe("workspaceFor", () => {
  const noFile = () => ({ exists: false, parsed: {} });
  const fileWith = (value: string) => () => ({ exists: true, parsed: { MULMOCLAUDE_WORKSPACE_PATH: value } });
  const cwd = path.resolve("/launch/here");

  it("takes the shell's value over .env, .env over the default, and resolves a relative one here", () => {
    assert.equal(workspaceFor({ MULMOCLAUDE_WORKSPACE_PATH: "/shell" }, cwd, fileWith("/file")), path.resolve("/shell"));
    assert.equal(workspaceFor({}, cwd, fileWith("/file")), path.resolve("/file"));
    assert.equal(workspaceFor({}, cwd, fileWith("rel")), path.resolve(cwd, "rel"));
    assert.equal(workspaceFor({}, cwd, noFile), path.join(homedir(), "mulmoclaude"));
  });
});

describe("askYesNo", () => {
  const ask = (deadlineMs = 1000) => {
    const input = new PassThrough();
    const answer = askYesNo("Install it? [y/N] ", { input, output: new PassThrough(), deadlineMs });
    return { input, answer };
  };

  it("is true only for yes", async () => {
    for (const [typed, expected] of [
      ["y\n", true],
      ["YES\n", true],
      ["n\n", false],
      ["\n", false],
    ] as const) {
      const { input, answer } = ask();
      input.write(typed);
      assert.equal(await answer, expected, JSON.stringify(typed));
    }
  });

  it("is false when the prompt closes or nobody answers in time", async () => {
    const closed = ask();
    closed.input.end();
    assert.equal(await closed.answer, false);
    assert.equal(await ask(SHORT_DEADLINE_MS).answer, false);
  });
});
