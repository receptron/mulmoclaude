#!/usr/bin/env node

// MulmoClaude launcher — `npx mulmoclaude` entry point.
//
// Ships with the server compiled to JS by prepare-dist.js + pre-built client
// (Vite), and runs the server with plain node.

import { execSync, spawn, spawnSync } from "child_process";
import { existsSync, realpathSync } from "fs";
import { constants as osConstants, homedir } from "os";
import { createRequire } from "module";
import { join, dirname, delimiter as PATH_DELIMITER } from "path";
import { fileURLToPath } from "url";

// Shared with `server/index.ts` — the launcher and the dev server use
// the same probe + fallback logic. See server/utils/port.mjs for why
// it's plain JS rather than TypeScript.
import { isPortFree, findAvailablePort, MAX_PORT_PROBES } from "../dist/server/utils/port.mjs";
import { parseDevPluginArgs } from "../dist/server/utils/dev-plugin-args.mjs";
import { cliFlagHelpLines, flagEnvOverrides } from "../dist/server/utils/cli-flags.mjs";
import { parseEnvFile, mergeLaunchEnv, describeLaunchEnvLoad, planLaunchEnv, describeIgnoredLaunchEnv } from "../dist/server/utils/launch-env.mjs";
import { LAUNCH_ENV_IGNORED_VAR, LAUNCH_ENV_PATH_VAR } from "../dist/server/utils/launch-vars.mjs";
import { findLiveInstancePort, instanceGuardMessage, serverPortPathIn, shouldStopForRunningInstance } from "../dist/server/utils/instance-guard.mjs";
import { resolveAbsoluteWorkspacePath } from "../dist/server/utils/workspace-path.mjs";
import { slowStartMessage, waitUntilReady } from "../dist/server/utils/wait-ready.mjs";
import { exitCodeOf } from "../dist/server/utils/exit-codes.mjs";
import { launchUrl } from "../dist/server/utils/browser-key.mjs";

const require = createRequire(import.meta.url);

const __dirname = dirname(fileURLToPath(import.meta.url));
const PKG_DIR = join(__dirname, "..");
const SERVER_ENTRY = join(PKG_DIR, "dist", "server", "index.js");
const DEFAULT_PORT = 3001;

// ── Helpers ─────────────────────────────────────────────────

function log(msg) {
  console.log(`\x1b[36m[mulmoclaude]\x1b[0m ${msg}`);
}

function error(msg) {
  console.error(`\x1b[31m[mulmoclaude]\x1b[0m ${msg}`);
}

function checkClaude() {
  try {
    execSync("claude --version", { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

// The link carries a query string, so it is quoted: `?` is a glob in sh, and
// `start` takes a first quoted argument as the window title.
function openCommandFor(target) {
  if (process.platform === "darwin") return `open "${target}"`;
  if (process.platform === "win32") return `start "" "${target}"`;
  return `xdg-open "${target}"`;
}

function printReadyBanner(url) {
  const bar = "─".repeat(50);
  console.log("");
  console.log(`\x1b[32m${bar}\x1b[0m`);
  console.log(`\x1b[32m  ✓ MulmoClaude is ready\x1b[0m`);
  console.log(`\x1b[32m  → ${url}\x1b[0m`);
  console.log(`\x1b[32m  Press Ctrl+C to stop.\x1b[0m`);
  console.log(`\x1b[32m${bar}\x1b[0m`);
  console.log("");
}

// ── Parse args ──────────────────────────────────────────────

const args = process.argv.slice(2);

// Edits the workspace's plugin ledger and exits — it never starts a server.
// Before the launcher's own --help, so `plugin --help` reaches the plugin usage.
// Imported lazily so the launch path does not load core's installer.
if (args[0] === "plugin") {
  const { runPluginCommand } = await import("../dist/server/utils/launcher/plugin.mjs");
  process.exit(await runPluginCommand(args.slice(1)));
}

if (args.includes("--help") || args.includes("-h")) {
  console.log(`
Usage: npx mulmoclaude [options]
       npx mulmoclaude create-shortcut [--dir <path>] [--yes]
       npx mulmoclaude token add <name> [--scope <scope>]... | list | revoke <name>
       npx mulmoclaude plugin add <source> [--yes] | remove <name> | list

Commands:
  create-shortcut      Create a clickable MulmoClaude.app (macOS) or Start
                       Menu shortcut (Windows) to start without a terminal
  token                Issue, list or revoke a named token for a bridge or
                       script; each can be revoked without touching the others
  plugin               Install, remove or list the workspace's plugins
                       (\`mulmoclaude plugin --help\` for the sources it takes)

Options:
  --port <number>      Server port (default: ${DEFAULT_PORT})
  --no-open            Don't open browser automatically
  --dev-plugin <path>  Load a plugin from a local project dir for development
                       (repeatable). Path can be absolute or relative to cwd.
                       The dir must have package.json and dist/index.js
                       (run \`yarn build\` or \`yarn dev\` in the plugin first).
${cliFlagHelpLines()}
  --version            Show version
  --help               Show this help
`);
  process.exit(0);
}

if (args.includes("--version")) {
  const { version } = require(join(PKG_DIR, "package.json"));
  console.log(`mulmoclaude ${version}`);
  process.exit(0);
}

// Generates the clickable app bundle and exits — it never starts a
// server. Imported lazily because the icon builder pulls in `sharp`,
// which nothing else on the launch path needs.
if (args[0] === "create-shortcut") {
  const { runCreateShortcut } = await import("../dist/server/utils/launcher/create-shortcut.mjs");
  const { version } = require(join(PKG_DIR, "package.json"));
  process.exit(await runCreateShortcut(args.slice(1), { version }));
}

// Edits the client-token store and exits — it never starts a server, and a
// running one picks the change up on its next request.
if (args[0] === "token") {
  const result = spawnSync(process.execPath, [join(PKG_DIR, "dist", "server", "api", "auth", "clientTokenCli.js"), ...args.slice(1)], {
    stdio: "inherit",
  });
  process.exit(exitCodeOf(result.status, result.signal, osConstants.signals));
}

const { requestedPort, portExplicit } = parsePortArg();
const noOpen = args.includes("--no-open");
const devPluginPaths = resolveDevPluginPaths();

function resolveDevPluginPaths() {
  const result = parseDevPluginArgs(args, process.cwd());
  if (!result.ok) {
    error(result.reason);
    process.exit(1);
  }
  for (const { rawInput, absPath } of result.resolved) {
    log(`[dev-plugin] ${rawInput} → ${absPath}`);
  }
  return result.resolved.map((entry) => entry.absPath);
}

function parsePortArg() {
  const idx = args.indexOf("--port");
  if (idx === -1) return { requestedPort: DEFAULT_PORT, portExplicit: false };
  const raw = args[idx + 1];
  if (raw === undefined) {
    error("--port requires a value (integer 1..65535)");
    process.exit(1);
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || String(parsed) !== raw || parsed < 1 || parsed > 65535) {
    error(`Invalid --port value: "${raw}" (expected integer 1..65535)`);
    process.exit(1);
  }
  return { requestedPort: parsed, portExplicit: true };
}

// ── Pre-flight checks ───────────────────────────────────────

if (!checkClaude()) {
  error("Claude Code CLI not found.");
  error("");
  error("Install it first:");
  error("  npm install -g @anthropic-ai/claude-code");
  error("  claude auth login");
  error("");
  error("Then try again: npx mulmoclaude");
  process.exit(1);
}

log("Claude Code CLI ✓");

if (!existsSync(SERVER_ENTRY)) {
  error(`Server source not found at ${SERVER_ENTRY}`);
  process.exit(1);
}

// ── Load `<launch-dir>/.env` ────────────────────────────────

// So `npx mulmoclaude` users keep secrets (e.g. GEMINI_API_KEY) next to where
// they launch — NOT inside the isolated ~/mulmoclaude workspace. Shell-exported
// vars win over the file, so `export GEMINI_API_KEY=…` still takes precedence.
//
// Before the port is resolved, because `MULMOCLAUDE_WORKSPACE_PATH` can come
// from this file: the single-instance guard below has to look at the same
// `.server-port` the spawned server will, and the server sees the merged value.
const launchEnvPath = join(process.cwd(), ".env");
const launchEnvFile = parseEnvFile(launchEnvPath);
// The workspace may not exist yet on a first launch; compare the raw path then.
const realPathOr = (value) => {
  try {
    return realpathSync.native(value);
  } catch {
    return value;
  }
};
const launchEnvPlan = planLaunchEnv({ launchDir: process.cwd(), processEnv: process.env, parsed: launchEnvFile.parsed, realPath: realPathOr });
if (launchEnvFile.exists && launchEnvPlan.ignoredBy !== null) error(describeIgnoredLaunchEnv(launchEnvPath, launchEnvPlan.ignoredBy));
const launchEnvExists = launchEnvFile.exists;
const launchEnvParsed = launchEnvPlan.parsed;
const { env: baseEnv, loadedKeys, skippedKeys } = mergeLaunchEnv(process.env, launchEnvParsed);
const launchEnvSummary = describeLaunchEnvLoad({ path: launchEnvPath, exists: launchEnvExists, loadedKeys, skippedKeys });
if (launchEnvSummary) log(launchEnvSummary);

// ── Refuse a second instance on this workspace ──────────────

// The icon launcher has always checked; this path did not, and walked forward
// off a busy port into a second server nobody asked for (#3079). Asked here
// rather than left to the server so the stop arrives before
// "Starting MulmoClaude on port …" claims otherwise.
const allowMultipleInstances = args.includes("--allow-multiple-instances") || baseEnv.MULMOCLAUDE_ALLOW_MULTIPLE_INSTANCES === "1";
const workspacePath = resolveAbsoluteWorkspacePath({ processEnv: baseEnv }, process.cwd());
const livePort = allowMultipleInstances ? null : await findLiveInstancePort(serverPortPathIn(workspacePath));
if (livePort !== null && shouldStopForRunningInstance({ livePort, allowMultiple: allowMultipleInstances })) {
  error(instanceGuardMessage(livePort));
  process.exit(1);
}

// ── Resolve a usable port ───────────────────────────────────

// Check the requested port before spawning the server — an explicit
// --port that's taken is a hard error (respect the user's choice),
// while the default can walk forward to the next free slot so casual
// double-launches don't crash.
const port = await chooseAvailablePort(requestedPort, portExplicit);

async function chooseAvailablePort(requested, explicit) {
  if (await isPortFree(requested)) return requested;
  if (explicit) {
    error(`Port ${requested} is already in use. Stop the other process or pick a different --port.`);
    process.exit(1);
  }
  const fallback = await findAvailablePort(requested + 1);
  if (fallback === null) {
    error(`Port ${requested} is in use and no free port found in ${requested}..${requested + MAX_PORT_PROBES - 1}.`);
    process.exit(1);
  }
  log(`Port ${requested} busy → using ${fallback} instead. (Pass --port <N> to pin.)`);
  return fallback;
}

// ── Start server ────────────────────────────────────────────

log(`Starting MulmoClaude on port ${port}...`);

const serverEnv = {
  ...baseEnv,
  NODE_ENV: "production",
  PORT: String(port),
};
// The server runs from the package folder, so a relative workspace would be read against that and
// not the folder the launcher (and `mulmoclaude plugin`) read it against.
if (baseEnv.MULMOCLAUDE_WORKSPACE_PATH) {
  serverEnv.MULMOCLAUDE_WORKSPACE_PATH = workspacePath;
}
if (devPluginPaths.length > 0) {
  serverEnv.MULMOCLAUDE_DEV_PLUGINS = devPluginPaths.join(PATH_DELIMITER);
}
// Hand the shell-shadowed `.env` keys to the server so it can raise an
// in-app notification (#2604). The log line above is easy to scroll past,
// and a user who edits `.env` while a stale shell export wins gets no
// other hint that the file is being ignored. Key NAMES only, never values.
// Deleted first, not just conditionally set: this var is ours to
// compute, and a value inherited from the shell (or from the `.env` we
// just merged) would otherwise reach the server and be reported as a
// conflict that does not exist.
delete serverEnv.MULMOCLAUDE_SHADOWED_ENV_KEYS;
if (skippedKeys.length > 0) {
  serverEnv.MULMOCLAUDE_SHADOWED_ENV_KEYS = skippedKeys.join(",");
}
// Hand over WHICH `.env` this was, so the server can name it when a key
// is missing (#2626). Set whether or not the file exists — "put it here"
// is exactly the case where it doesn't. An icon launch has no launch
// directory to name, and the server cannot recompute this: its own cwd is
// the package directory, not the user's.
serverEnv[LAUNCH_ENV_PATH_VAR] = launchEnvPath;
// spawn() drops undefined values, so a stale flag from the shell does not reach the server.
serverEnv[LAUNCH_ENV_IGNORED_VAR] = launchEnvPlan.ignoredBy === null ? undefined : "1";
// Boolean CLI flags that mirror an env var (#1089 + bundle): inject
// the corresponding VAR=1 into the spawned server so the flag is
// equivalent to the env-var prefix. The server reads these via
// server/system/env.ts.
for (const [flagEnv, value] of Object.entries(flagEnvOverrides(args))) {
  serverEnv[flagEnv] = value;
  log(`[flag] ${flagEnv}=${value}`);
}

const server = spawn(process.execPath, [SERVER_ENTRY], {
  cwd: PKG_DIR,
  env: serverEnv,
  stdio: "inherit",
});

// Print a ready banner + optionally open the browser once the server
// actually responds — not a fixed-delay timer, so the banner appears
// right when the UI is reachable.
const url = `http://localhost:${port}`;

// The pairing link (#3855): a browser opened from it stays signed in while the
// Docker sandbox runs. Read once the server answers, which is after it wrote the key.
function openBrowserWhenReady() {
  const target = launchUrl(url, homedir());
  printReadyBanner(target);
  if (noOpen) return;
  try {
    // url is http://localhost:<numeric-port>; the key is 64 hex characters.
    execSync(openCommandFor(target), { stdio: "pipe" });
  } catch {
    log(`Open your browser: ${target}`);
  }
}

// Not awaited: the shutdown handlers below must be live while the server boots.
async function openBrowserOnceServerAnswers() {
  const isServerAlive = () => server.exitCode === null && server.signalCode === null;
  const ready = await waitUntilReady({ port, isServerAlive, onSlowStart: () => log(slowStartMessage(url, { willOpenBrowser: !noOpen })) });
  if (ready) openBrowserWhenReady();
}
openBrowserOnceServerAnswers();

// Graceful shutdown
process.on("SIGINT", () => {
  server.kill("SIGTERM");
  process.exit(0);
});

process.on("SIGTERM", () => {
  server.kill("SIGTERM");
  process.exit(0);
});

server.on("exit", (code, signal) => {
  process.exit(exitCodeOf(code, signal, osConstants.signals));
});
