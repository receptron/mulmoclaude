// `mulmoclaude plugin …` (#3703): the I/O around plugin-command.mjs. Installing itself is
// @mulmoclaude/core's, so MulmoClaude and MulmoTerminal write the shared ledger the same way.
import { statSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { installRuntimePlugin, parseLedger, readLedgerForWrite, uninstallRuntimePlugin } from "@mulmoclaude/core/runtime-plugins";
import { mergeLaunchEnv, parseEnvFile } from "../launch-env.mjs";
import { resolveAbsoluteWorkspacePath } from "../workspace-path.mjs";
import { githubTokenFrom, privateRepositoryHint } from "../github-token.mjs";
import {
  exitCodeFor,
  installResultLines,
  installSourceFor,
  listLines,
  parsePluginArgs,
  planLines,
  PLUGIN_USAGE,
  pluginPathsFor,
  removeResultLines,
} from "./plugin-command.mjs";

// Long enough for a person reading the plan above the question; a wrapper that gives the process a
// terminal nobody types into would otherwise wait forever.
export const ANSWER_DEADLINE_MS = 60_000;

// What is at `abs`, for deciding whether an argument names a package file. Never throws: a path that
// cannot be read is "none", and core then says why when it tries to read it.
export function pathKind(abs) {
  try {
    const info = statSync(abs);
    if (info.isDirectory()) return "directory";
    return info.isFile() ? "file" : "other";
  } catch {
    return "none";
  }
}

/** Resolves true only for a typed yes; a closed prompt or the deadline passing is no. */
export function askYesNo(question, { input = process.stdin, output = process.stdout, deadlineMs = ANSWER_DEADLINE_MS } = {}) {
  return new Promise((resolve) => {
    const prompt = createInterface({ input, output });
    const deadline = { timer: null, settled: false };
    const settle = (answer) => {
      if (deadline.settled) return;
      deadline.settled = true;
      clearTimeout(deadline.timer);
      prompt.close();
      resolve(answer);
    };
    deadline.timer = setTimeout(() => settle(false), deadlineMs);
    prompt.on("close", () => settle(false));
    prompt.question(question, (answer) => settle(/^y(es)?$/i.test(answer.trim())));
  });
}

/** The workspace the server would use if started here: the shell's environment, then `.env` here. */
export function workspaceFor(env, cwd, readEnvFile = parseEnvFile) {
  const { parsed } = readEnvFile(path.join(cwd, ".env"));
  const { env: merged } = mergeLaunchEnv(env, parsed);
  return resolveAbsoluteWorkspacePath({ processEnv: merged }, cwd);
}

const defaultEffects = () => ({
  fetch: globalThis.fetch,
  ask: (question) => askYesNo(question),
  isTTY: Boolean(process.stdin.isTTY),
  env: process.env,
  cwd: process.cwd(),
  pathKind,
  out: (line) => console.log(line),
  err: (line) => console.error(line),
});

// The question is asked only after the plan is shown; an unanswered one installs nothing.
const confirmWith = (effects, yes) => async (plan) => {
  planLines(plan).forEach(effects.out);
  if (yes) return true;
  return effects.ask("Install it? [y/N] ");
};

async function addPlugin(target, yes, paths, effects) {
  // Refused before the download: with no terminal there is nobody to answer.
  if (!yes && !effects.isTTY) {
    effects.err("No terminal to ask in: pass --yes to install without the question.");
    return 2;
  }
  const chosen = installSourceFor(target, effects.cwd, effects.pathKind);
  if ("error" in chosen) {
    effects.err(chosen.error);
    return 2;
  }
  const githubToken = githubTokenFrom(effects.env);
  const result = await installRuntimePlugin(chosen.source, { paths, fetch: effects.fetch, githubToken, confirm: confirmWith(effects, yes) });
  installResultLines(result).forEach(result.status === "failed" ? effects.err : effects.out);
  const hint = result.status === "failed" ? privateRepositoryHint(chosen.source, result.error, githubToken !== undefined, "in this shell") : null;
  if (hint !== null) effects.err(hint);
  return exitCodeFor(result.status);
}

async function removePlugin(name, paths, effects) {
  const result = await uninstallRuntimePlugin(name, paths);
  removeResultLines(result, name).forEach(result.status === "failed" ? effects.err : effects.out);
  return exitCodeFor(result.status);
}

async function listPlugins(paths, effects) {
  const read = await readLedgerForWrite(paths.ledgerPath);
  if (!read.ok) {
    effects.err(read.error);
    return 1;
  }
  listLines(parseLedger(read.raw)).forEach(effects.out);
  return exitCodeFor("listed");
}

/** Runs the command and resolves its exit status; the caller exits with it. */
export async function runPluginCommand(args, effects = defaultEffects()) {
  const parsed = parsePluginArgs(args);
  if ("help" in parsed) return (effects.out(PLUGIN_USAGE), 0);
  if ("error" in parsed) return (effects.err(parsed.error), effects.err(PLUGIN_USAGE), 2);
  const paths = pluginPathsFor(workspaceFor(effects.env, effects.cwd));
  effects.out(`Ledger: ${paths.ledgerPath}`);
  if (parsed.action === "add") return addPlugin(parsed.target, parsed.yes, paths, effects);
  if (parsed.action === "remove") return removePlugin(parsed.target, paths, effects);
  return listPlugins(paths, effects);
}
