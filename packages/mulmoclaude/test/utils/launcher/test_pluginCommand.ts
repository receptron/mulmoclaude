// Tests for `server/utils/launcher/plugin-command.mjs` — what `mulmoclaude plugin` parses and prints.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";

import {
  exitCodeFor,
  installResultLines,
  installSourceFor,
  listLines,
  parsePluginArgs,
  planLines,
  pluginPathsFor,
  removeResultLines,
  RESTART_LINE,
  type PathKind,
} from "../../../server/utils/launcher/plugin-command.mjs";
import { githubTokenFrom, privateRepositoryHint } from "../../../server/utils/github-token.mjs";
import { WORKSPACE_DIRS, WORKSPACE_FILES } from "../../../server/workspace/paths.js";
import type { InstallPlan, LedgerEntry } from "@mulmoclaude/core/runtime-plugins";

describe("parsePluginArgs", () => {
  it("asks for help with no arguments, --help or -h", () => {
    for (const args of [[], ["--help"], ["add", "-h"]]) assert.deepEqual(parsePluginArgs(args), { help: true }, args.join(" "));
  });

  it("reads each command with its one argument, and --yes for add only", () => {
    assert.deepEqual(parsePluginArgs(["add", "x-plugin"]), { action: "add", target: "x-plugin", yes: false });
    assert.deepEqual(parsePluginArgs(["add", "--yes", "x-plugin"]), { action: "add", target: "x-plugin", yes: true });
    assert.deepEqual(parsePluginArgs(["remove", "x-plugin"]), { action: "remove", target: "x-plugin", yes: false });
    assert.deepEqual(parsePluginArgs(["list"]), { action: "list", target: null, yes: false });
  });

  it("refuses an unknown command, an unknown flag, --yes off add, and the wrong number of arguments", () => {
    const errorOf = (args: string[]) => {
      const parsed = parsePluginArgs(args);
      return "error" in parsed ? parsed.error : null;
    };
    assert.equal(errorOf(["install", "x"]), "Unknown plugin command: install");
    assert.equal(errorOf(["add", "x", "--force"]), "Unknown option for plugin add: --force");
    assert.equal(errorOf(["remove", "x", "--yes"]), "--yes is only for plugin add");
    assert.equal(errorOf(["add"]), "plugin add needs exactly one source");
    assert.equal(errorOf(["remove", "a", "b"]), "plugin remove needs exactly one name");
    assert.equal(errorOf(["list", "x"]), "plugin list takes no arguments");
  });
});

describe("installSourceFor", () => {
  const cwd = path.resolve("/work/here");
  const kinds = (entries: Record<string, PathKind>) => (abs: string) => entries[abs] ?? "none";

  it("passes npm names and github: sources on as typed", () => {
    for (const target of ["x-plugin", "@scope/x-plugin@1.2.0", "x@next", "github:o/r#v1", "github:o/r.tgz"]) {
      assert.deepEqual(installSourceFor(target, cwd, kinds({})), { source: target }, target);
    }
  });

  it("turns a path, or file: in any case, into file:<absolute path> against the folder it runs in", () => {
    const abs = path.resolve(cwd, "out/x-1.0.0.tgz");
    for (const target of ["./out/x-1.0.0.tgz", "file:out/x-1.0.0.tgz", "FILE:out/x-1.0.0.tgz"]) {
      assert.deepEqual(installSourceFor(target, cwd, kinds({ [abs]: "file" })), { source: `file:${abs}` }, target);
    }
    assert.deepEqual(installSourceFor(abs, cwd, kinds({})), { source: `file:${abs}` });
  });

  it("treats a bare name ending in .tgz as a file only when that file is there", () => {
    const abs = path.resolve(cwd, "x-1.0.0.tgz");
    assert.deepEqual(installSourceFor("x-1.0.0.tgz", cwd, kinds({ [abs]: "file" })), { source: `file:${abs}` });
    assert.deepEqual(installSourceFor("x-1.0.0.tgz", cwd, kinds({})), { source: "x-1.0.0.tgz" });
  });

  it("refuses a folder with what to do instead", () => {
    const abs = path.resolve(cwd, "my-plugin");
    const chosen = installSourceFor("./my-plugin", cwd, kinds({ [abs]: "directory" }));
    assert.ok("error" in chosen && chosen.error.includes("npm pack"));
  });
});

describe("pluginPathsFor", () => {
  it("names the same plugins/, ledger and cache the server reads", () => {
    const workspace = path.resolve("/ws");
    assert.deepEqual(pluginPathsFor(workspace), {
      pluginsDir: path.join(workspace, WORKSPACE_DIRS.plugins),
      ledgerPath: path.join(workspace, WORKSPACE_FILES.pluginsLedger),
      cacheDir: path.join(workspace, WORKSPACE_DIRS.pluginCache),
    });
  });
});

describe("printed lines", () => {
  const entry: LedgerEntry = {
    name: "x-plugin",
    version: "2.0.0",
    tgz: "x-plugin-2.0.0.tgz",
    source: "npm:x-plugin@2.0.0",
    installedAt: "2026-12-02T00:00:00.000Z",
  };
  const plan: InstallPlan = { name: "x-plugin", version: "2.0.0", source: "npm:x-plugin@2.0.0", tgz: "x-plugin-2.0.0.tgz", replaces: null };

  it("shows the plan, what it replaces, and that the code is not run now", () => {
    const lines = planLines({ ...plan, replaces: { ...entry, version: "1.0.0" } });
    assert.equal(lines[0], "About to install x-plugin@2.0.0");
    assert.ok(lines.some((line) => line.includes("replacing the installed 1.0.0")));
    assert.ok(lines.at(-1)?.includes("not run now"));
  });

  it("ends a change with the restart line, and a failure without it", () => {
    assert.deepEqual(installResultLines({ status: "installed", entry, replaced: null }), ["Installed x-plugin@2.0.0.", RESTART_LINE]);
    assert.deepEqual(installResultLines({ status: "failed", error: "boom" }), ["Not installed: boom"]);
    assert.deepEqual(installResultLines({ status: "cancelled", plan }), ["Not installed."]);
    assert.equal(removeResultLines({ status: "removed", entry }, "x-plugin").at(-1), RESTART_LINE);
    assert.deepEqual(removeResultLines({ status: "not-installed" }, "x-plugin"), ["x-plugin is not in the ledger."]);
  });

  it("lists entries, or says there are none", () => {
    assert.deepEqual(listLines([]), ["No plugins installed."]);
    assert.match(listLines([entry])[0] ?? "", /^x-plugin@2\.0\.0 {2}npm:x-plugin@2\.0\.0 {2}installed /);
  });

  it("succeeds only for a finished change or a list", () => {
    for (const status of ["installed", "removed", "listed"] as const) assert.equal(exitCodeFor(status), 0, status);
    for (const status of ["cancelled", "failed", "not-installed"] as const) assert.equal(exitCodeFor(status), 1, status);
  });
});

describe("the GitHub token", () => {
  it("is taken from GITHUB_TOKEN, trimmed, and absent when blank", () => {
    assert.equal(githubTokenFrom({ GITHUB_TOKEN: " t0k " }), "t0k");
    for (const value of [undefined, "", "   "]) assert.equal(githubTokenFrom({ GITHUB_TOKEN: value }), undefined);
  });

  it("adds a hint only to a GitHub 404 sent without a token", () => {
    assert.match(privateRepositoryHint("github:o/r", "HTTP 404 from api", false, "in this shell") ?? "", /GITHUB_TOKEN/);
    assert.equal(privateRepositoryHint("github:o/r", "HTTP 404 from api", true, "in this shell"), null);
    assert.equal(privateRepositoryHint("x-plugin", "HTTP 404 from registry", false, "in this shell"), null);
    assert.equal(privateRepositoryHint("github:o/r", "HTTP 500", false, "in this shell"), null);
  });
});
