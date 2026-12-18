// A restored MulmoScript card shows the script as it is on disk now, and only a script the tool would open.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import { isolateHome } from "../helpers/isolatedHome.js";
import { isRecord } from "../../server/utils/types.js";

const STORED = { title: "stored" };
const ON_DISK = { title: "on disk" };

const scriptIn = (entry: unknown): unknown => {
  const result = isRecord(entry) ? entry.result : undefined;
  const data = isRecord(result) ? result.data : undefined;
  return isRecord(data) ? data.script : undefined;
};

describe("GET /api/sessions/:id with a MulmoScript card", () => {
  let home = "";
  let chatDir = "";
  let restoreHome: () => void = () => {};
  let resetSessions: () => void = () => {};
  let server: http.Server;

  const restoredScript = async (sessionId: string, filePath: string): Promise<unknown> => {
    const card = { source: "tool", type: "tool_result", result: { toolName: "presentMulmoScript", data: { filePath, script: STORED } } };
    await writeFile(path.join(chatDir, `${sessionId}.jsonl`), `${JSON.stringify(card)}\n`);
    const address = server.address();
    assert.ok(address !== null && typeof address === "object");
    const response = await fetch(`http://127.0.0.1:${address.port}/api/sessions/${sessionId}`);
    const entries: unknown = await response.json();
    assert.ok(Array.isArray(entries));
    return scriptIn(entries.at(-1));
  };

  before(async () => {
    home = await realpath(await mkdtemp(path.join(tmpdir(), "mulmo-session-script-")));
    restoreHome = isolateHome(home);
    const { WORKSPACE_PATHS } = await import("../../server/workspace/paths.js");
    chatDir = WORKSPACE_PATHS.chat;
    await Promise.all([mkdir(chatDir, { recursive: true }), mkdir(path.join(home, ".claude"))]);
    const { __resetForTests } = await import("../../server/events/session-store/index.js");
    resetSessions = __resetForTests;
    const app = express();
    app.use((await import("../../server/api/routes/sessions.js")).default);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    resetSessions();
    restoreHome();
    await rm(home, { recursive: true, force: true });
  });

  it("reads the script again", async () => {
    await writeFile(path.join(home, "deck.json"), JSON.stringify(ON_DISK));
    assert.deepEqual(await restoredScript("plain", path.join(home, "deck.json")), ON_DISK);
  });

  it("keeps the stored script when the file is not a script", async () => {
    await writeFile(path.join(home, "made.pdf"), JSON.stringify(ON_DISK));
    await symlink(path.join(home, "made.pdf"), path.join(home, "made.json"));
    assert.deepEqual(await restoredScript("media", path.join(home, "made.json")), STORED);
  });

  it("keeps the stored script when the file is private to the host", async () => {
    await writeFile(path.join(home, ".claude", "deck.json"), JSON.stringify(ON_DISK));
    await symlink(path.join(home, ".claude", "deck.json"), path.join(home, "private.json"));
    assert.deepEqual(await restoredScript("private", path.join(home, "private.json")), STORED);
  });
});
