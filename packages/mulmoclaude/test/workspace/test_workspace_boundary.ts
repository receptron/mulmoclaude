// The stores, with the boundary bound as the server binds it: a folder of the workspace linked elsewhere is never
// written to or deleted from while the agent is sandboxed. The sandbox has not been probed here, which counts as on.
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import path from "node:path";
import { tmpdir } from "node:os";
import { configureWorkspaceBoundary } from "@mulmoclaude/core/files";
import express from "express";
import type { AddressInfo } from "node:net";
import { isolateHome } from "../helpers/isolatedHome.js";

const SKILL = { description: "d", body: "b" };
let home = "";
let elsewhere = "";
let restoreHome = (): void => {};

const load = async () => ({
  workspace: await import("../../server/workspace/workspace.js"),
  boundary: await import("../../server/workspace/boundary.js"),
  skills: await import("../../server/workspace/skills/writer.js"),
  markdown: await import("../../server/utils/files/markdown-store.js"),
  sessions: await import("../../server/utils/files/session-io.js"),
  roles: await import("../../server/utils/files/roles-io.js"),
  catalog: await import("../../server/workspace/skills/catalog.js"),
  overrides: await import("../../server/utils/files/scheduler-overrides-io.js"),
  opening: await import("../../server/workspace/openWorkspace.js"),
  customDirs: await import("../../server/workspace/custom-dirs.js"),
  external: await import("../../server/workspace/skills/external/install.js"),
  events: await import("../../server/events/session-store/index.js"),
  sessionRoutes: (await import("../../server/api/routes/sessions.js")).default,
  dailyPass: await import("../../server/workspace/journal/dailyPass.js"),
  optimizationPass: await import("../../server/workspace/journal/optimizationPass.js"),
  journalState: await import("../../server/workspace/journal/state.js"),
  promptFiles: await import("../../server/agent/promptFiles.js"),
});
let app: Awaited<ReturnType<typeof load>>;

const inWorkspace = (...parts: string[]): string => path.join(app.workspace.workspacePath, ...parts);

/** Puts a link to `elsewhere` where a workspace folder would be, with `files` already in it. */
function linkAway(dir: string, files: Record<string, string>): void {
  Object.entries(files).forEach(([name, text]) => {
    mkdirSync(path.dirname(path.join(elsewhere, name)), { recursive: true });
    writeFileSync(path.join(elsewhere, name), text);
  });
  rmSync(inWorkspace(dir), { recursive: true, force: true });
  mkdirSync(path.dirname(inWorkspace(dir)), { recursive: true });
  symlinkSync(elsewhere, inWorkspace(dir), "junction");
}

const snapshot = (): [string, string | null][] =>
  readdirSync(elsewhere, { recursive: true, withFileTypes: true })
    .map((entry): [string, string | null] => {
      const full = path.join(entry.parentPath, entry.name);
      return [path.relative(elsewhere, full), entry.isFile() ? readFileSync(full, "utf-8") : null];
    })
    .sort(([left], [right]) => left.localeCompare(right));

async function leavesElsewhereAlone(act: () => unknown): Promise<void> {
  const before_ = snapshot();
  await assert.rejects(async () => act(), { name: "WorkspaceEscapeError" });
  assert.deepEqual(snapshot(), before_);
}

describe("workspace boundary in the host's stores", () => {
  before(async () => {
    home = realpathSync.native(mkdtempSync(path.join(tmpdir(), "boundary-home-")));
    restoreHome = isolateHome(home);
    app = await load();
    app.boundary.configureHostWorkspaceBoundary();
  });
  after(() => {
    configureWorkspaceBoundary(null);
    restoreHome();
    rmSync(home, { recursive: true, force: true });
  });
  beforeEach(() => {
    elsewhere = realpathSync.native(mkdtempSync(path.join(tmpdir(), "boundary-elsewhere-")));
    mkdirSync(app.workspace.workspacePath, { recursive: true });
  });
  afterEach(() => {
    rmSync(app.workspace.workspacePath, { recursive: true, force: true });
    rmSync(elsewhere, { recursive: true, force: true });
  });

  it("writes no plugin prompt files into a help folder linked elsewhere", () => {
    const definition = { name: "presentThing", prompt: "full", promptCompact: "compact", promptFiles: { "guide.md": "# guide" } };
    linkAway("config/helps", { "mine.md": "mine" });
    const before_ = snapshot();
    app.promptFiles.syncHostPromptFiles([{ packageName: "@example/split", definition }], app.workspace.workspacePath);
    assert.deepEqual(snapshot(), before_);
  });

  it("writes no plugin prompt files into a help folder that is a link to another workspace folder", () => {
    const definition = { name: "presentThing", prompt: "full", promptCompact: "compact", promptFiles: { "guide.md": "# guide" } };
    const theirs = inWorkspace("data", "@example", "split");
    mkdirSync(theirs, { recursive: true });
    writeFileSync(path.join(theirs, "mine.md"), "mine");
    mkdirSync(inWorkspace("config", "helps"), { recursive: true });
    symlinkSync(inWorkspace("data"), inWorkspace("config", "helps", "plugins"), "junction");
    app.promptFiles.syncHostPromptFiles([{ packageName: "@example/split", definition }], app.workspace.workspacePath);
    assert.deepEqual(readdirSync(theirs), ["mine.md"]);
  });

  it("saves, updates and deletes a skill in an ordinary workspace", async () => {
    const input = { workspaceRoot: app.workspace.workspacePath, name: "plain", ...SKILL };
    assert.equal((await app.skills.saveProjectSkill(input)).kind, "saved");
    assert.equal((await app.skills.updateProjectSkill({ ...input, body: "b2" })).kind, "updated");
    assert.match(readFileSync(inWorkspace(".claude", "skills", "plain", "SKILL.md"), "utf-8"), /b2/);
    assert.equal((await app.skills.deleteProjectSkill(input)).kind, "deleted");
    assert.equal(existsSync(inWorkspace(".claude", "skills", "plain")), false);
  });

  it("does not save, update or delete a skill through a linked skills folder", async () => {
    linkAway(path.join(".claude", "skills"), { "taken/SKILL.md": "---\ndescription: theirs\n---\n\nkeep\n" });
    const workspaceRoot = app.workspace.workspacePath;
    await leavesElsewhereAlone(() => app.skills.saveProjectSkill({ workspaceRoot, name: "fresh", ...SKILL }));
    await leavesElsewhereAlone(() => app.skills.updateProjectSkill({ workspaceRoot, name: "taken", ...SKILL }));
    await leavesElsewhereAlone(() => app.skills.deleteProjectSkill({ workspaceRoot, name: "taken" }));
  });

  it("does not save a document through a linked artifacts folder", async () => {
    linkAway("artifacts", {});
    await leavesElsewhereAlone(() => app.markdown.saveMarkdown("text", "doc"));
  });

  it("does not append to or delete a session through a linked chat folder", async () => {
    linkAway(path.join("conversations", "chat"), { "abc.jsonl": "theirs\n", "abc.json": "{}" });
    await leavesElsewhereAlone(() => app.sessions.appendSessionLine("abc", "{}"));
    await leavesElsewhereAlone(() => app.sessions.deleteSessionFiles("abc"));
  });

  const deleteSession = async (sessionId: string): Promise<number> => {
    const server = express().use(app.sessionRoutes).listen(0, "127.0.0.1");
    await once(server, "listening");
    const { port } = server.address() as AddressInfo;
    try {
      return (await fetch(`http://127.0.0.1:${port}/api/sessions/${sessionId}`, { method: "DELETE" })).status;
    } finally {
      server.close();
    }
  };

  it("keeps a whole session when its index may not be changed", async () => {
    mkdirSync(inWorkspace("conversations", "chat"), { recursive: true });
    const files = ["abc.jsonl", "abc.json"].map((name) => inWorkspace("conversations", "chat", name));
    files.forEach((file) => writeFileSync(file, "{}"));
    linkAway(path.join("conversations", "chat", "index"), { "abc.json": "{}" });
    assert.equal(await deleteSession("abc"), 500);
    assert.deepEqual(files.map(existsSync), [true, true]);
    rmSync(inWorkspace("conversations", "chat", "index"), { recursive: true });
    assert.equal(await deleteSession("abc"), 200);
    assert.deepEqual(files.map(existsSync), [false, false]);
  });

  it("leaves a day to be summarised again when its topics may not be written", async () => {
    const workspaceRoot = app.workspace.workspacePath;
    mkdirSync(inWorkspace("conversations", "chat"), { recursive: true });
    writeFileSync(inWorkspace("conversations", "chat", "abc.jsonl"), `${JSON.stringify({ source: "user", type: "text", message: "hi" })}\n`);
    linkAway(path.join("conversations", "summaries", "topics"), {});
    const summarize = async (prompt: string): Promise<string> =>
      prompt.startsWith("You are the journal archivist")
        ? JSON.stringify({ dailySummaryMarkdown: "# day", topicUpdates: [{ slug: "tea", action: "create", content: "tea" }] })
        : JSON.stringify({ facts: [] });
    const deps = { workspaceRoot, summarize, activeSessionIds: new Set<string>() };
    const refused = await app.dailyPass.runDailyPass(app.journalState.defaultState(), deps);
    assert.deepEqual([refused.result.daysTouched.length, refused.result.skipped.length], [0, 1]);
    assert.deepEqual(refused.nextState.processedSessions, {});
    assert.equal(existsSync(inWorkspace("conversations", "summaries", "daily")), false);
    rmSync(inWorkspace("conversations", "summaries", "topics"), { recursive: true });
    const repaired = await app.dailyPass.runDailyPass(refused.nextState, deps);
    assert.deepEqual(repaired.result.topicsCreated, ["tea"]);
  });

  it("merges no topic when its sources may not be archived", async () => {
    const workspaceRoot = app.workspace.workspacePath;
    const topics = inWorkspace("conversations", "summaries", "topics");
    mkdirSync(topics, { recursive: true });
    ["green-tea", "tea"].forEach((slug) => writeFileSync(path.join(topics, `${slug}.md`), slug));
    linkAway(path.join("conversations", "summaries", "archive"), {});
    const summarize = async (): Promise<string> => JSON.stringify({ merges: [{ into: "tea", from: ["green-tea"], newContent: "both" }], archives: [] });
    const pass = () => app.optimizationPass.runOptimizationPass(app.journalState.defaultState(), { workspaceRoot, summarize });
    assert.equal((await pass()).result.skipped, true);
    assert.equal(readFileSync(path.join(topics, "tea.md"), "utf-8"), "tea");
    rmSync(inWorkspace("conversations", "summaries", "archive"), { recursive: true });
    assert.deepEqual((await pass()).result.mergedSlugs, ["green-tea"]);
  });

  it("does not save schedule overrides or delete a role through a linked config folder", async () => {
    linkAway("config", { "roles/mine.json": "{}" });
    await leavesElsewhereAlone(() => app.overrides.saveSchedulerOverrides({}, app.workspace.workspacePath));
    await leavesElsewhereAlone(() => app.roles.deleteRole("mine", app.workspace.workspacePath));
  });

  it("still starts when a folder the setup writes to is a link out, and writes nothing there", () => {
    linkAway("config", { "keep.txt": "theirs" });
    const before_ = snapshot();
    app.workspace.initWorkspace();
    assert.deepEqual(snapshot(), before_);
    assert.equal(existsSync(inWorkspace(".git")), true);
  });

  it("still starts when a folder it creates is a link to nothing", () => {
    mkdirSync(inWorkspace("conversations"), { recursive: true });
    symlinkSync(path.join(elsewhere, "later"), inWorkspace("conversations", "chat"), "junction");
    app.workspace.initWorkspace();
    assert.deepEqual(snapshot(), []);
    assert.equal(existsSync(inWorkspace(".git")), true);
  });

  it("creates no repository at the target of a .git link to nothing", () => {
    symlinkSync(path.join(elsewhere, "newgit"), inWorkspace(".git"), "junction");
    app.workspace.initWorkspace();
    assert.deepEqual(snapshot(), []);
  });

  it("names the custom folder that is a link out, and none when all are inside", () => {
    const entry = (dir: string) => ({ path: dir, description: "", structure: "flat" as const });
    linkAway(path.join("data", "aa"), {});
    assert.equal(app.customDirs.refusedCustomDir([entry("data/bb"), entry("data/aa/x")])?.path, "data/aa/x");
    assert.equal(app.customDirs.refusedCustomDir([entry("data/bb")]), null);
  });

  it("reports a skill that another request activated first as already active", async () => {
    const workspaceRoot = app.workspace.workspacePath;
    const preset = inWorkspace("data", "skills", "catalog", "preset", "mc-test");
    mkdirSync(preset, { recursive: true });
    writeFileSync(path.join(preset, "SKILL.md"), "---\ndescription: d\n---\n\nb\n");
    const star = () => app.catalog.starCatalogEntry("preset", "mc-test", { workspaceRoot });
    const kinds = (await Promise.all([star(), star()])).map((result) => result.kind);
    assert.deepEqual(kinds.sort(), ["already-active", "starred"]);
  });

  it("creates the custom folders after one that is a link out", () => {
    const entry = (dir: string) => ({ path: dir, description: "", structure: "flat" as const });
    app.customDirs.saveCustomDirs([entry("data/aa/x"), entry("data/bb")]);
    linkAway(path.join("data", "aa"), {});
    app.workspace.initWorkspace();
    assert.deepEqual(snapshot(), []);
    assert.equal(existsSync(inWorkspace("data", "bb")), true);
  });

  it("binds the boundary and learns about the sandbox before it sets the workspace up", async () => {
    configureWorkspaceBoundary(null);
    linkAway("config", {});
    const probe = { answer: (): void => {} };
    const answered = new Promise<void>((resolve) => {
      probe.answer = resolve;
    });
    const opening = app.opening.openWorkspace(() => answered);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(existsSync(inWorkspace(".git")), false);
    probe.answer();
    await opening;
    assert.equal(existsSync(inWorkspace(".git")), true);
    assert.deepEqual(snapshot(), []);
  });

  it("does not remove an installed skill repository through a linked folder", async () => {
    linkAway(path.join("data", "skills", "catalog", "external"), { "acme-repo/SKILL.md": "theirs" });
    const deps = { workspaceRoot: app.workspace.workspacePath, cacheRoot: path.join(home, "cache") };
    await leavesElsewhereAlone(() => app.external.uninstallExternalRepo("acme-repo", deps));
  });

  it("does not append a tool call through a linked chat folder", async () => {
    linkAway(path.join("conversations", "chat"), { "abc.jsonl": "theirs\n" });
    await leavesElsewhereAlone(() => app.events.persistToolCallEvent(inWorkspace("conversations", "chat", "abc.jsonl"), {}));
  });

  it("leaves no active skill behind when its copy is refused, and the next attempt works", async () => {
    const workspaceRoot = app.workspace.workspacePath;
    const preset = inWorkspace("data", "skills", "catalog", "preset", "mc-test");
    const skillText = "---\ndescription: d\n---\n\nb\n";
    linkAway(path.join("data", "skills", "catalog", "preset", "mc-test"), { "SKILL.md": skillText });
    await assert.rejects(app.catalog.starCatalogEntry("preset", "mc-test", { workspaceRoot }));
    assert.equal(existsSync(inWorkspace(".claude", "skills", "mc-test")), false);
    rmSync(preset, { recursive: true, force: true });
    mkdirSync(preset, { recursive: true });
    writeFileSync(path.join(preset, "SKILL.md"), skillText);
    assert.equal((await app.catalog.starCatalogEntry("preset", "mc-test", { workspaceRoot })).kind, "starred");
    assert.equal(readFileSync(inWorkspace(".claude", "skills", "mc-test", "SKILL.md"), "utf-8"), skillText);
  });
});
