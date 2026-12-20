// Coverage for two of the three feature gates inside `maybeRunJournal`:
// the ENOENT-disable latch and the `force` flag that bypasses the
// interval check (#799 PR4).
//
// The third gate — the in-process lock — is intentionally NOT covered
// here. Exercising it deterministically requires holding the first
// call mid-flight while a second runs, which means leaving an
// unresolved Promise around the module-level `running` flag. Any
// failure path before the explicit release leaks `running = true`
// into sibling tests and corrupts their state. The lock itself is
// trivially correct (one synchronous boolean check at the top of
// `maybeRunJournal`); leaving it to manual inspection beats
// flake-prone unit coverage.

import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "fs/promises";
import { mkdirSync, realpathSync, symlinkSync } from "node:fs";
import { configureWorkspaceBoundary } from "@mulmoclaude/core/files";
import { summariesRoot, TOPICS_DIR } from "../../server/workspace/journal/paths.js";

import path from "path";
import { __resetForTests, maybeRunJournal } from "../../server/workspace/journal/index.js";
import { ClaudeCliNotFoundError, type Summarize } from "../../server/workspace/journal/archivist-cli.js";
import { startMemoryMigrations } from "../../server/workspace/memory/startup.js";
import { makeTempDir } from "../helpers/tempDir.js";

async function makeFreshWorkspace(): Promise<string> {
  const tmpRoot = makeTempDir("mulmo-maybe-run-journal-");
  // One text event so dailyPass has something to summarise.
  // `parseEntry` only accepts EVENT_TYPES.text / .toolResult — a
  // session with zero parseable events bucketizes empty and the
  // archivist is never called, which would defeat the test.
  const sessionId = "11111111-1111-1111-1111-111111111111";
  const sessionFile = path.join(tmpRoot, "conversations", "chat", `${sessionId}.jsonl`);
  await mkdir(path.dirname(sessionFile), { recursive: true });
  await writeFile(sessionFile, `${JSON.stringify({ source: "user", type: "text", message: "hi" })}\n`);
  return tmpRoot;
}

describe("maybeRunJournal — feature gates", () => {
  let workspaceRoot: string;

  beforeEach(async () => {
    __resetForTests();
    workspaceRoot = await makeFreshWorkspace();
  });

  it("trips the disable latch on ClaudeCliNotFoundError; subsequent calls return without invoking summarize", async () => {
    let summarizeCalls = 0;
    const summarize: Summarize = async () => {
      summarizeCalls++;
      throw new ClaudeCliNotFoundError();
    };

    await maybeRunJournal({ workspaceRoot, mode: "haiku", summarize, force: true });
    assert.equal(summarizeCalls, 1, "first call should hit summarize and trip the disable latch");

    let secondSummarizeCalls = 0;
    const livelyStub: Summarize = async () => {
      secondSummarizeCalls++;
      return '{"dailySummaryMarkdown":"# x","topicUpdates":[]}';
    };
    await maybeRunJournal({ workspaceRoot, mode: "haiku", summarize: livelyStub, force: true });
    assert.equal(secondSummarizeCalls, 0, "after disable, summarize must not be reached");
  });

  it("force: true bypasses the interval gate even when timestamps say not-due", async () => {
    // Seed _state.json (canonical path is conversations/summaries/_state.json
    // — see server/utils/files/journal-io.ts) with very recent run
    // timestamps. Without force, the wrapper should short-circuit at
    // isDailyDue / isOptimizationDue and never call summarize.
    const stateDir = path.join(workspaceRoot, "conversations", "summaries");
    await mkdir(stateDir, { recursive: true });
    const recentIso = new Date().toISOString();
    await writeFile(
      path.join(stateDir, "_state.json"),
      JSON.stringify({
        version: 1,
        lastDailyRunAt: recentIso,
        lastOptimizationRunAt: recentIso,
        dailyIntervalHours: 1,
        optimizationIntervalDays: 7,
        processedSessions: {},
        knownTopics: [],
      }),
      "utf-8",
    );

    let summarizeCalls = 0;
    const summarize: Summarize = async () => {
      summarizeCalls++;
      return '{"dailySummaryMarkdown":"# x","topicUpdates":[]}';
    };

    await maybeRunJournal({ workspaceRoot, mode: "haiku", summarize });
    assert.equal(summarizeCalls, 0, "without force the recent timestamps should gate out");

    await maybeRunJournal({ workspaceRoot, mode: "haiku", summarize, force: true });
    assert.ok(summarizeCalls >= 1, "force must bypass the interval gate and reach summarize");
  });
});

// Follow-up to #1944: `mode: "off"` is a hard kill switch. Even under
// `force: true` the pass must return without touching the summarizer or
// state files.
describe("maybeRunJournal — mode kill switch", () => {
  let workspaceRoot: string;

  beforeEach(async () => {
    __resetForTests();
    workspaceRoot = await makeFreshWorkspace();
  });

  it("returns immediately when mode is 'off' — no summarize, even with force", async () => {
    let summarizeCalls = 0;
    const summarize: Summarize = async () => {
      summarizeCalls++;
      return '{"dailySummaryMarkdown":"# x","topicUpdates":[]}';
    };

    await maybeRunJournal({ workspaceRoot, mode: "off", summarize, force: true });
    assert.equal(summarizeCalls, 0, "off must short-circuit before summarize");
  });

  it("threads the selected model through to the archivist summarize call", async () => {
    const received: (string | undefined)[] = [];
    const summarize: Summarize = async (_sys, _user, opts) => {
      received.push(opts?.model);
      return '{"dailySummaryMarkdown":"# x","topicUpdates":[]}';
    };

    await maybeRunJournal({ workspaceRoot, mode: "sonnet", summarize, force: true });
    assert.ok(received.length >= 1, "summarize must have been called at least once");
    assert.deepEqual(new Set(received), new Set(["sonnet"]), "every summarize call must receive the selected model");
  });
});

// Long enough for an unblocked pass over the one-event fixture to finish and reach summarize.
const UNBLOCKED_PASS_WINDOW_MS = 300;

describe("maybeRunJournal — waits for the boot-time memory migrations (#3454)", () => {
  let workspaceRoot: string;

  beforeEach(async () => {
    __resetForTests();
    workspaceRoot = await makeFreshWorkspace();
  });

  it("does not reach summarize until the migrations settle, and a trigger arriving meanwhile returns without a second pass", async () => {
    let migrationsReleased = false;
    let releaseMigrations: () => void = () => {};
    const migrations = new Promise<void>((resolve) => {
      releaseMigrations = resolve;
    });
    let summarizeCalls = 0;
    let summarizeCallsBeforeRelease = 0;
    const summarize: Summarize = async () => {
      summarizeCalls++;
      if (!migrationsReleased) summarizeCallsBeforeRelease++;
      return '{"dailySummaryMarkdown":"# x","topicUpdates":[]}';
    };
    startMemoryMigrations(workspaceRoot, [() => migrations]);
    const opts = { workspaceRoot, mode: "haiku" as const, summarize, force: true };

    const waitingRun = maybeRunJournal(opts);
    await maybeRunJournal(opts);
    await Promise.race([waitingRun, new Promise<void>((resolve) => setTimeout(resolve, UNBLOCKED_PASS_WINDOW_MS))]);
    migrationsReleased = true;
    releaseMigrations();
    await waitingRun;
    assert.equal(summarizeCallsBeforeRelease, 0, "nothing may run while the migrations are in flight");

    __resetForTests();
    let singlePassCalls = 0;
    const countingSummarize: Summarize = async () => {
      singlePassCalls++;
      return '{"dailySummaryMarkdown":"# x","topicUpdates":[]}';
    };
    await maybeRunJournal({ workspaceRoot: await makeFreshWorkspace(), mode: "haiku", summarize: countingSummarize, force: true });
    assert.ok(singlePassCalls >= 1, "baseline: one pass over the same input reaches summarize");
    assert.equal(summarizeCalls, singlePassCalls, "exactly one pass ran after release: the waiting run, not the concurrent trigger");
  });
});

describe("maybeRunJournal — a day the summaries folder refuses", () => {
  it("is not sent for memory extraction, since it stays unprocessed and comes back", { skip: process.platform === "win32" }, async () => {
    __resetForTests();
    const workspaceRoot = realpathSync.native(await makeFreshWorkspace());
    const outside = realpathSync.native(makeTempDir("mulmo-maybe-run-journal-outside-"));
    mkdirSync(summariesRoot(workspaceRoot), { recursive: true });
    symlinkSync(outside, path.join(summariesRoot(workspaceRoot), TOPICS_DIR), "junction");
    const systems: string[] = [];
    const summarize: Summarize = async (system) => {
      systems.push(system);
      return '{"dailySummaryMarkdown":"# x","topicUpdates":[]}';
    };
    configureWorkspaceBoundary({ root: workspaceRoot, enforced: () => true });
    try {
      await maybeRunJournal({ workspaceRoot, mode: "haiku", summarize, force: true });
    } finally {
      configureWorkspaceBoundary(null);
    }
    assert.deepEqual(systems, []);
  });
});
