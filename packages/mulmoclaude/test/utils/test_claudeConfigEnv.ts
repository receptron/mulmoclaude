// End-to-end wiring for the two Claude-config env vars, spawned as child
// processes because `server/system/env.ts` snapshots `process.env` once at
// module load — assigning `process.env.CLAUDE_CONFIG_DIR` in this process is a
// no-op, so the env-set branch is only reachable from a fresh interpreter.
//
// `test_claudeConfigPath.ts` covers the helpers by passing overrides directly.
// That cannot see the bug #2654 was about: `claudeConfigDir()` honoured
// `CLAUDE_CONFIG_DIR` while `claudeConfigJson()` ignored it, so the two Docker
// `-v` args ended up in DIFFERENT directories. The invariant lives across two
// call sites and a frozen env snapshot, which is what this file pins.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isRecord } from "../../server/utils/types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const localRequire = createRequire(import.meta.url);
const repoRoot = resolve(__dirname, "..", "..");
// Absolute URLs so the child resolves them regardless of its cwd, and tsx's
// loader entry via `--import` so it can consume the `.ts` sources directly —
// same approach as `test/plugins/test_preset_loader_node_path.ts`.
const CONFIG_PATH_URL = pathToFileURL(resolve(repoRoot, "server", "utils", "claudeConfigPath.ts")).href;
const SANDBOX_CONFIG_URL = pathToFileURL(resolve(repoRoot, "server", "agent", "sandboxClaudeConfig.ts")).href;
const TSX_LOADER_URL = pathToFileURL(localRequire.resolve("tsx")).href;

const HOME = "/home/u";
const CONFIG_DIR = "/relocated/claude-config";
const EXPLICIT_JSON = "/elsewhere/claude.json";

// The helpers compose with `path.join`, so their output is backslash-separated on
// Windows — where `yarn test` also runs (`lint_test_windows.yaml`). Expectations
// go through `join` too, and the `-v` expectations additionally through the same
// separator rewrite `config.ts`'s `toDockerPath` applies, since Docker only ever
// accepts forward slashes.
const homeClaudeDir = join(HOME, ".claude");
const homeClaudeJson = join(HOME, ".claude.json");

interface ResolvedPaths {
  dir: string;
  json: string;
  overlaySource: string | undefined;
  claudeJsonSource: string | undefined;
  cliJson: string;
}

// The child hands back JSON, i.e. `unknown`. Narrowing it here means a child that
// crashed halfway and printed a partial object fails as "malformed payload"
// rather than as a confusing `undefined !== "/home/u/.claude"`.
function isResolvedPaths(value: unknown): value is ResolvedPaths {
  if (!isRecord(value)) return false;
  const optionalStrings = [value.overlaySource, value.claudeJsonSource].every((mount) => mount === undefined || typeof mount === "string");
  return typeof value.dir === "string" && typeof value.json === "string" && typeof value.cliJson === "string" && optionalStrings;
}

// `sandboxClaudeConfigPaths` is included on purpose: it is what turns the two
// helpers into the sandbox's overlay sources and `.claude.json` copy (#3865), so
// a future edit that hands one helper an override and not the other shows up here.
function probeScript(): string {
  return `
    const { claudeConfigDir, claudeConfigJson } = await import(${JSON.stringify(CONFIG_PATH_URL)});
    const { sandboxClaudeConfigPaths } = await import(${JSON.stringify(SANDBOX_CONFIG_URL)});
    const sandboxPaths = sandboxClaudeConfigPaths(${JSON.stringify(HOME)});
    process.stdout.write(JSON.stringify({
      dir: claudeConfigDir(${JSON.stringify(HOME)}),
      json: claudeConfigJson(${JSON.stringify(HOME)}),
      overlaySource: sandboxPaths.hostConfigDir,
      claudeJsonSource: sandboxPaths.hostClaudeJson,
      cliJson: sandboxPaths.cliClaudeJson,
    }));
  `;
}

// Both vars are removed before the case's own values go in, so a developer who
// has genuinely relocated their Claude install cannot leak into the
// "neither is set" case.
function childEnvWith(claudeEnv: Record<string, string>): Record<string, string | undefined> {
  const inherited = { ...process.env };
  delete inherited.CLAUDE_CONFIG_DIR;
  delete inherited.CLAUDE_CONFIG_JSON;
  return { ...inherited, ...claudeEnv };
}

function resolveInChild(claudeEnv: Record<string, string>): ResolvedPaths {
  const args = ["--import", TSX_LOADER_URL, "--input-type=module", "-e", probeScript()];
  const stdout = execFileSync(process.execPath, args, {
    cwd: repoRoot,
    env: childEnvWith(claudeEnv),
    encoding: "utf-8",
  });
  const parsed: unknown = JSON.parse(stdout);
  assert.ok(isResolvedPaths(parsed), `child returned a malformed payload: ${stdout}`);
  return parsed;
}

describe("CLAUDE_CONFIG_DIR / CLAUDE_CONFIG_JSON wiring (#2654)", () => {
  it("keeps both paths under the home dir when neither var is set", () => {
    const paths = resolveInChild({});
    assert.equal(paths.dir, homeClaudeDir);
    assert.equal(paths.json, homeClaudeJson);
    assert.equal(paths.overlaySource, homeClaudeDir);
    assert.equal(paths.claudeJsonSource, homeClaudeJson);
  });

  it("moves .claude.json into CLAUDE_CONFIG_DIR, so both mounts stay in one directory", () => {
    const paths = resolveInChild({ CLAUDE_CONFIG_DIR: CONFIG_DIR });
    const configJson = join(CONFIG_DIR, ".claude.json");
    assert.equal(paths.dir, CONFIG_DIR);
    assert.equal(paths.json, configJson);
    assert.equal(paths.overlaySource, CONFIG_DIR);
    assert.equal(paths.claudeJsonSource, configJson);
  });

  it("lets an explicit CLAUDE_CONFIG_JSON win over CLAUDE_CONFIG_DIR", () => {
    const paths = resolveInChild({ CLAUDE_CONFIG_DIR: CONFIG_DIR, CLAUDE_CONFIG_JSON: EXPLICIT_JSON });
    assert.equal(paths.dir, CONFIG_DIR);
    assert.equal(paths.json, EXPLICIT_JSON);
    assert.equal(paths.claudeJsonSource, EXPLICIT_JSON);
    // The CLI itself never reads CLAUDE_CONFIG_JSON, so its own file stays protected.
    assert.equal(paths.cliJson, join(CONFIG_DIR, ".claude.json"));
  });

  it("keeps the CLI's own .claude.json at home when only CLAUDE_CONFIG_JSON is set", () => {
    const paths = resolveInChild({ CLAUDE_CONFIG_JSON: EXPLICIT_JSON });
    assert.equal(paths.claudeJsonSource, EXPLICIT_JSON);
    assert.equal(paths.cliJson, homeClaudeJson);
  });

  it("treats a blank CLAUDE_CONFIG_DIR as unset rather than mounting a cwd-relative path", () => {
    const paths = resolveInChild({ CLAUDE_CONFIG_DIR: "   " });
    assert.equal(paths.dir, homeClaudeDir);
    assert.equal(paths.json, homeClaudeJson);
    assert.equal(paths.claudeJsonSource, homeClaudeJson);
  });
});
