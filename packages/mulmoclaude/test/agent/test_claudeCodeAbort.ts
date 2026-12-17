// A Stop pressed before the turn reaches the CLI must not still send it (#3865):
// the abort listener is attached only after the user message is written.

import { after, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { syncBuiltinESMExports } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { claudeCodeBackend } from "../../server/agent/backend/claude-code.js";
import type { AgentInput } from "../../server/agent/backend/types.js";
import { ROLES } from "../../src/config/roles.js";
import { ONE_SECOND_MS } from "../../server/utils/time.js";
import { EVENT_TYPES } from "../../src/types/events.js";
import { claudeBinPath } from "../../server/utils/claudeBin.js";

class FakeChild extends EventEmitter {
  readonly stdin = Object.assign(new EventEmitter(), { write: mock.fn(), end: mock.fn() });
  readonly stdout = Readable.from([]);
  readonly stderr = Readable.from([]);
  killed = false;
  readonly kill = mock.fn(() => {
    this.killed = true;
    setImmediate(() => this.emit("close", null));
    return true;
  });
}

const workspacePath = mkdtempSync(path.join(tmpdir(), "claude-abort-"));
after(() => rmSync(workspacePath, { recursive: true, force: true }));
// `spawn` is mocked, so no CLI is needed — but on Windows the resolver throws
// before spawn when none is installed. Resolving as on POSIX fills its cache.
before(() => claudeBinPath({ resetCache: true, platform: "linux" }));

function agentInput(abortSignal: AbortSignal): AgentInput {
  return {
    systemPrompt: "",
    message: "hello",
    role: ROLES[0],
    workspacePath,
    sessionId: "abort-test",
    port: 0,
    activePlugins: [],
    extraAllowedTools: [],
    abortSignal,
    useDocker: false,
  };
}

// Runs the turn with `spawn` answered by `onSpawn`, and returns the events it yielded.
async function runWithSpawn(input: AgentInput, onSpawn: () => FakeChild): Promise<unknown[]> {
  const spawned = mock.method(childProcess, "spawn", onSpawn);
  syncBuiltinESMExports();
  try {
    const events: unknown[] = [];
    for await (const event of claudeCodeBackend.runAgent(input)) events.push(event);
    return events;
  } finally {
    spawned.mock.restore();
    syncBuiltinESMExports();
  }
}

// A missing check can leave the turn waiting on a CLI that never answers; it fails by timeout.
const TURN_TIMEOUT = { timeout: 5 * ONE_SECOND_MS };

describe("claude-code backend — Stop before the turn is sent", () => {
  it("never spawns the CLI when Stop came first", TURN_TIMEOUT, async () => {
    const controller = new AbortController();
    controller.abort();
    const onSpawn = mock.fn(() => new FakeChild());
    const events = await runWithSpawn(agentInput(controller.signal), onSpawn);
    assert.equal(onSpawn.mock.callCount(), 0);
    assert.deepEqual(events, []);
  });

  it("kills the CLI without writing the message when Stop lands while it starts", TURN_TIMEOUT, async () => {
    const controller = new AbortController();
    const child = new FakeChild();
    await runWithSpawn(agentInput(controller.signal), () => {
      setImmediate(() => {
        controller.abort();
        child.emit("spawn");
      });
      return child;
    });
    assert.equal(child.stdin.write.mock.callCount(), 0);
    assert.equal(child.kill.mock.callCount(), 1);
  });

  it("writes the message when nothing was stopped", TURN_TIMEOUT, async () => {
    const controller = new AbortController();
    const child = new FakeChild();
    const events = await runWithSpawn(agentInput(controller.signal), () => {
      setImmediate(() => {
        child.emit("spawn");
        setImmediate(() => child.emit("close", 0));
      });
      return child;
    });
    assert.equal(child.stdin.write.mock.callCount(), 1);
    assert.deepEqual(events, []);
  });
});

// `close` fires once; a listener attached after it, while the turn is still being
// prepared (attachments are converted after the spawn), would wait for ever.
describe("claude-code backend — a CLI that exits before the turn is read", () => {
  it("ends the turn when the CLI closes right after it starts", TURN_TIMEOUT, async () => {
    const child = new FakeChild();
    const events = await runWithSpawn(agentInput(new AbortController().signal), () => {
      setImmediate(() => {
        child.emit("spawn");
        child.emit("close", 1, null);
      });
      return child;
    });
    assert.deepEqual(events, [{ type: EVENT_TYPES.error, message: "claude exited with code 1" }]);
  });
});
