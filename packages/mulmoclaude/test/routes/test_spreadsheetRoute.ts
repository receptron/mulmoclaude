// Route-level checks for presentSpreadsheet on POST /api/spreadsheet: a call without `path`
// creates a workbook, one naming the saved workbook by `path` edits that same file in place, a
// stale `baseVersion` or a mixed call writes nothing, and every file a call changes is announced
// on the file channel and to the spreadsheet View's scope — including those written before a
// later export failed, which the reply then names. Driven with plain Request / Response mocks, as in
// `test_presentDocumentRoute.ts`; HOME is redirected before the route module is imported.

import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import type { Request, Response } from "express";
import { isolateHome } from "../helpers/isolatedHome.js";
import { API_ROUTES } from "../../src/config/apiRoutes.js";
import { ONE_SECOND_MS } from "../../server/utils/time.js";

type Handler = (req: Request, res: Response) => Promise<void> | void;
interface RouterInternals {
  stack: { route?: { path: string; stack: { method: string; handle: Handler }[] } }[];
}
interface ResBody {
  message?: string;
  data?: { sheets: unknown };
}

const ROUTE = API_ROUTES.spreadsheet.create.url;
const POLL_INTERVAL_MS = 10;
const STALE_VERSION = "0".repeat(64);

function extractPostHandler(mod: { default: unknown }): Handler {
  const router = mod.default as unknown as RouterInternals;
  const layer = router.stack.find((frame) => frame.route?.path === ROUTE)?.route?.stack.find((entry) => entry.method === "post");
  if (!layer) throw new Error(`route POST ${ROUTE} not registered`);
  return layer.handle;
}

async function call(handler: Handler, body: unknown): Promise<{ status: number; body: ResBody | undefined }> {
  const state: { status: number; body: ResBody | undefined } = { status: 200, body: undefined };
  const res = {
    status(code: number) {
      state.status = code;
      return res;
    },
    json(payload: ResBody) {
      state.body = payload;
      return res;
    },
  };
  await handler({ body, params: {}, path: ROUTE } as unknown as Request, res as unknown as Response);
  return state;
}

const savedPath = (body: ResBody | undefined): string => {
  const sheets = body?.data?.sheets;
  assert.equal(typeof sheets, "string", `expected a saved path, got ${JSON.stringify(body)}`);
  return String(sheets);
};

let tmpRoot: string;
let workspaceDir: string;
let spreadsheetsDir: string;
let restoreHome: () => void = () => {};
let handler: Handler;
const published: string[] = [];

before(async () => {
  tmpRoot = await mkdtemp(path.join(tmpdir(), "mulmo-spreadsheet-route-"));
  restoreHome = isolateHome(tmpRoot);
  workspaceDir = (await import("../../server/workspace/workspace.js")).workspacePath;
  assert.ok(workspaceDir.startsWith(tmpRoot), `workspace ${workspaceDir} is not under ${tmpRoot}`);
  spreadsheetsDir = path.join(workspaceDir, (await import("../../server/workspace/paths.js")).WORKSPACE_DIRS.spreadsheets);
  const { initFileChangePublisher } = await import("../../server/events/file-change.js");
  initFileChangePublisher({ publish: (channel: string) => void published.push(channel) });
  handler = extractPostHandler(await import("../../server/api/routes/plugins.js"));
});

beforeEach(() => {
  published.length = 0;
});

after(async () => {
  restoreHome();
  await rm(tmpRoot, { recursive: true, force: true });
});

const readWorkbook = (rel: string): Promise<string> => readFile(path.join(workspaceDir, rel), "utf-8");

/** Announcements are fire-and-forget after the reply, so wait for the expected channels. */
async function waitForChannels(channels: string[]): Promise<void> {
  const deadline = Date.now() + ONE_SECOND_MS;
  while (!channels.every((channel) => published.includes(channel))) {
    if (Date.now() > deadline) assert.fail(`missing ${channels.filter((channel) => !published.includes(channel)).join(", ")}; got ${published.join(", ")}`);
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

/** Long enough for an announcement to have arrived had one been sent. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS * 10));

const versionOf = (message: string | undefined): string => {
  const match = /\(version ([0-9a-f]+)\)/.exec(message ?? "");
  assert.ok(match, `no version in ${message}`);
  return match[1] ?? "";
};

async function createWorkbookWithVersion(): Promise<{ workbook: string; version: string }> {
  const created = await call(handler, { title: "Budget", sheets: [{ name: "Data", data: [[{ v: 1 }, { v: "=A1*2" }]] }] });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const workbook = savedPath(created.body);
  await waitForChannels([`file:${workbook}`]);
  published.length = 0;
  return { workbook, version: versionOf(created.body?.message) };
}

const createWorkbook = async (): Promise<string> => (await createWorkbookWithVersion()).workbook;

describe(`POST ${ROUTE}`, () => {
  it("edits the saved workbook in place and announces it to the spreadsheet View", async () => {
    const workbook = await createWorkbook();
    const filesBefore = await readdir(path.join(workspaceDir, path.dirname(workbook)));
    const edited = await call(handler, { title: "Budget", path: workbook, edits: [{ op: "set", cell: "Data!A1", v: 5 }] });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(savedPath(edited.body), workbook);
    assert.match(await readWorkbook(workbook), /"v":5/);
    assert.deepEqual(await readdir(path.join(workspaceDir, path.dirname(workbook))), filesBefore, "an edit creates no new workbook");
    await waitForChannels([`file:${workbook}`, `plugin:spreadsheet:file:${workbook}`]);
  });

  it("refuses a stale baseVersion with a reply, writing and announcing nothing", async () => {
    const { workbook, version } = await createWorkbookWithVersion();
    const contentBefore = await readWorkbook(workbook);
    const stale = await call(handler, { title: "Budget", path: workbook, baseVersion: STALE_VERSION, edits: [{ op: "set", cell: "Data!A1", v: 9 }] });
    assert.equal(stale.status, 200, JSON.stringify(stale.body));
    assert.equal(stale.body?.data, undefined);
    assert.match(stale.body?.message ?? "", new RegExp(`Its version is now ${version}`));
    assert.equal(await readWorkbook(workbook), contentBefore);
    await settle();
    assert.deepEqual(published, []);
  });

  it("accepts the version the previous call reported", async () => {
    const workbook = await createWorkbook();
    const first = await call(handler, { title: "Budget", path: workbook, edits: [{ op: "set", cell: "Data!A1", v: 2 }] });
    const second = await call(handler, {
      title: "Budget",
      path: workbook,
      baseVersion: versionOf(first.body?.message),
      edits: [{ op: "set", cell: "Data!A1", v: 3 }],
    });
    assert.equal(savedPath(second.body), workbook);
    assert.match(await readWorkbook(workbook), /"v":3/);
  });

  it("refuses a call that both creates and edits, writing nothing", async () => {
    await mkdir(spreadsheetsDir, { recursive: true });
    const countFiles = async (): Promise<number> => (await readdir(spreadsheetsDir, { recursive: true })).length;
    const filesBefore = await countFiles();
    const mixed = await call(handler, { title: "Budget", sheets: [{ name: "Data", data: [[1]] }], edits: [{ op: "set", cell: "Data!A1", v: 2 }] });
    assert.equal(mixed.status, 500);
    assert.match(mixed.body?.message ?? "", /not both/);
    assert.equal(await countFiles(), filesBefore);
    await settle();
    assert.deepEqual(published, []);
  });

  it("announces an export the call wrote", async () => {
    const workbook = await createWorkbook();
    const exported = "artifacts/exports/budget.csv";
    const result = await call(handler, { title: "Budget", path: workbook, edits: [{ op: "set", cell: "Data!A1", v: 7 }], export: [{ file: exported }] });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.match(await readWorkbook(exported), /7/);
    await waitForChannels([`file:${workbook}`, `file:${exported}`]);
  });

  it("replies with every file written when a later export fails, and announces only those", async () => {
    const written = "artifacts/exports/first.csv";
    const blocked = "artifacts/exports/blocked.csv";
    await mkdir(path.join(workspaceDir, blocked), { recursive: true });
    const failed = await call(handler, {
      title: "Budget",
      sheets: [{ name: "Data", data: [[{ v: 8 }]] }],
      export: [{ file: written }, { file: blocked }],
    });
    assert.equal(failed.status, 200, JSON.stringify(failed.body));
    assert.equal(failed.body?.data, undefined);
    const message = failed.body?.message ?? "";
    const workbook = /(artifacts\/spreadsheets\/\S+\.json)/.exec(message)?.[1] ?? "";
    assert.match(message, new RegExp(`^Stopped partway\\. .*${written.replaceAll(".", "\\.")}.*Then it failed`));
    assert.match(await readWorkbook(workbook), /"v":8/);
    assert.match(await readWorkbook(written), /8/);
    await waitForChannels([`file:${workbook}`, `plugin:spreadsheet:file:${workbook}`, `file:${written}`]);
    assert.ok(!published.includes(`file:${blocked}`), published.join(", "));
  });

  it("replies with the edited workbook when its only export fails", async () => {
    const workbook = await createWorkbook();
    const blocked = "artifacts/exports/blocked-edit.csv";
    await mkdir(path.join(workspaceDir, blocked), { recursive: true });
    const failed = await call(handler, { title: "Budget", path: workbook, edits: [{ op: "set", cell: "Data!A1", v: 8 }], export: [{ file: blocked }] });
    assert.equal(failed.status, 200, JSON.stringify(failed.body));
    assert.equal(failed.body?.data, undefined);
    assert.match(failed.body?.message ?? "", new RegExp(`^Stopped partway\\. .*${workbook.replaceAll(".", "\\.")}\\. Then it failed`));
    assert.match(await readWorkbook(workbook), /"v":8/);
    await waitForChannels([`file:${workbook}`, `plugin:spreadsheet:file:${workbook}`]);
    assert.ok(!published.includes(`file:${blocked}`), published.join(", "));
  });

  it("refuses a body that is not a tool call, including the View's dispatch shapes", async () => {
    const workbook = await createWorkbook();
    const contentBefore = await readWorkbook(workbook);
    const bodies = [
      "not a call",
      { kind: "loadSpreadsheet", path: workbook },
      { kind: "saveSpreadsheet", path: workbook, sheets: [{ name: "Data", data: [[{ v: 99 }]] }] },
    ];
    const replies = await Promise.all(bodies.map((body) => call(handler, body)));
    replies.forEach((reply) => {
      assert.equal(reply.status, 500);
      assert.match(reply.body?.message ?? "", /the request body is not a tool call/);
    });
    assert.equal(await readWorkbook(workbook), contentBefore);
    await settle();
    assert.deepEqual(published, []);
  });
});
