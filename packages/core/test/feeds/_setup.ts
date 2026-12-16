// Shared host wiring for the feeds-engine tests. Importing this module wires the
// collection + feeds (+ notifier) host singletons. Each test file runs in its own
// process (node --test spawns one per file), so the module-load configuration is
// conflict-free.
//
// The engine takes the workspace root as an explicit argument in every test, so
// the hosts' default roots are placeholders. The agent-ingest worker runner is
// folded into `configureFeedsHost` in production (single-shot); tests vary it per
// case, so `spawnWorker` delegates to a swappable holder exposed via
// `setTestWorker`.

import { mkdir, writeFile } from "node:fs/promises";

import path from "node:path";
import { configureCollectionHost } from "../../src/collection/server/index.ts";
import { configureNotifier, setNotifierFilePaths } from "../../src/notifier/index.ts";
import { configureFeedsHost, type AgentWorkerRunner } from "../../src/feeds/server/index.ts";
import { makeTempDir } from "../helpers/tempDir.js";

const noopLog = { error: () => {}, warn: () => {}, info: () => {}, debug: () => {} };
const PLACEHOLDER_ROOT = "/feeds-test-placeholder";

const DEFAULT_RUNNER: AgentWorkerRunner = async () => ({ ok: false, error: "no test worker set" });
let currentRunner: AgentWorkerRunner = DEFAULT_RUNNER;

/** State writes the test is holding back, each released by calling it. */
let heldWrites: (() => void)[] | null = null;

/** Hold every state write until released, so a test can line up what other
 *  work does meanwhile. Returns the queue of held writes; `releaseWrites` ends it. */
export function holdWrites(): (() => void)[] {
  heldWrites = [];
  return heldWrites;
}

// How long a race waits for the first state write; a correct run reaches it at once.
const FIRST_WRITE_WAIT_MS = 10_000;
// How long a race waits for the second operation's write. A queue never lets it
// arrive (that is what is being tested), so this only bounds the time a BROKEN
// queue gets to show itself; it can never fail a correct one.
const SECOND_WRITE_WAIT_MS = 1_000;
const POLL_MS = 5;

async function waitFor(ready: () => boolean, limitMs: number): Promise<boolean> {
  const deadline = Date.now() + limitMs;
  while (!ready() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  return ready();
}

/** Run `first` until its state write is pending and held, THEN start `second`,
 *  so `second` reads the state before `first`'s write lands unless something
 *  orders them. Once `secondReady` holds (by default at once), `second` gets a
 *  window to reach its own write; then every write is released. Resolves when
 *  both have ended, with the time the writes were released. */
export async function raceAgainstHeldWrite(
  first: () => Promise<unknown>,
  second: () => Promise<unknown>,
  secondReady: () => boolean = () => true,
): Promise<number> {
  const held = holdWrites();
  const firstEnded = first();
  if (!(await waitFor(() => held.length > 0, FIRST_WRITE_WAIT_MS))) {
    releaseWrites();
    throw new Error("the first operation never reached its state write");
  }
  const secondEnded = second();
  if (!(await waitFor(secondReady, FIRST_WRITE_WAIT_MS))) {
    releaseWrites();
    throw new Error("the second operation never became ready");
  }
  await waitFor(() => held.length > 1, SECOND_WRITE_WAIT_MS);
  const releasedAtMs = Date.now();
  releaseWrites();
  await Promise.all([firstEnded, secondEnded]);
  return releasedAtMs;
}

/** Release the held writes and stop holding new ones. */
export function releaseWrites(): void {
  const held = heldWrites ?? [];
  heldWrites = null;
  held.forEach((release) => release());
}

/** Swap the agent-ingest worker launcher the engine will call. */
export function setTestWorker(runner: AgentWorkerRunner): void {
  currentRunner = runner;
}

/** Per-test reset hook: point the notifier at a fresh temp store with a no-op
 *  pub-sub (so the agent-ingest failure-bell path can publish/clear without
 *  throwing) AND restore the worker runner to its default, so a test that omits
 *  `setTestWorker()` can't silently reuse the previous test's runner. */
export function resetNotifierForTest(): void {
  currentRunner = DEFAULT_RUNNER;
  releaseWrites();
  const dir = makeTempDir("feeds-notifier-");
  configureNotifier({
    writeJson: async (filePath, data) => {
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, JSON.stringify(data, null, 2));
    },
    publishEvent: () => {},
  });
  setNotifierFilePaths({ active: path.join(dir, "active.json"), history: path.join(dir, "history.json") });
}

configureCollectionHost({
  workspaceRoot: PLACEHOLDER_ROOT,
  log: noopLog,
  paths: {
    userSkillsDir: () => path.join(PLACEHOLDER_ROOT, ".user-skills"),
    projectSkillsDir: (root) => path.join(root, ".claude", "skills"),
    feedsRoot: (root) => path.join(root, "feeds"),
    skillsStagingDir: (root) => path.join(root, "data", "skills"),
    archiveDir: "data/archive",
    collectionsRegistriesConfig: (root) => path.join(root, "config", "collections-registries.json"),
  },
  isPresetSlug: () => false,
});

configureFeedsHost({
  workspaceRoot: PLACEHOLDER_ROOT,
  log: noopLog,
  writeFileAtomic: async (filePath, content) => {
    const held = heldWrites;
    if (held) await new Promise<void>((release) => held.push(release));
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, content);
  },
  spawnWorker: (args) => currentRunner(args),
});
