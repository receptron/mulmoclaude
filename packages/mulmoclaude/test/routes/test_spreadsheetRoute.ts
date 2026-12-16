// Route-level checks for presentSpreadsheet on POST /api/spreadsheet: a call without `path`
// creates a workbook, and one naming the saved workbook by `path` edits that same file in place
// (refusing a stale `baseVersion`). Driven with plain Request / Response mocks, as in
// `test_presentDocumentRoute.ts`; HOME is redirected before the route module is imported.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import type { Request, Response } from "express";
import { isolateHome } from "../helpers/isolatedHome.js";

type Handler = (req: Request, res: Response) => Promise<void> | void;
interface RouterInternals {
  stack: { route?: { path: string; stack: { method: string; handle: Handler }[] } }[];
}
interface ResBody {
  message?: string;
  data?: { sheets: unknown };
}

const ROUTE = "/api/spreadsheet";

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
let restoreHome: () => void = () => {};
let handler: Handler;

before(async () => {
  tmpRoot = await mkdtemp(path.join(tmpdir(), "mulmo-spreadsheet-route-"));
  restoreHome = isolateHome(tmpRoot);
  workspaceDir = (await import("../../server/workspace/workspace.js")).workspacePath;
  handler = extractPostHandler(await import("../../server/api/routes/plugins.js"));
});

after(async () => {
  restoreHome();
  await rm(tmpRoot, { recursive: true, force: true });
});

const readWorkbook = (rel: string): Promise<string> => readFile(path.join(workspaceDir, rel), "utf-8");

async function createWorkbook(): Promise<string> {
  const created = await call(handler, { title: "Budget", sheets: [{ name: "Data", data: [[{ v: 1 }, { v: "=A1*2" }]] }] });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  return savedPath(created.body);
}

const versionOf = (message: string | undefined): string => {
  const match = /\(version ([0-9a-f]+)\)/.exec(message ?? "");
  assert.ok(match, `no version in ${message}`);
  return match[1] ?? "";
};

describe("POST /api/spreadsheet", () => {
  it("edits the saved workbook in place when the call names its path", async () => {
    const workbook = await createWorkbook();
    const filesBefore = await readdir(path.join(workspaceDir, path.dirname(workbook)));
    const edited = await call(handler, { title: "Budget", path: workbook, edits: [{ op: "set", cell: "Data!A1", v: 5 }] });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(savedPath(edited.body), workbook);
    assert.match(await readWorkbook(workbook), /"v":5/);
    assert.deepEqual(await readdir(path.join(workspaceDir, path.dirname(workbook))), filesBefore, "an edit creates no new workbook");
  });

  it("leaves the file untouched when the edit names a stale baseVersion", async () => {
    const workbook = await createWorkbook();
    const contentBefore = await readWorkbook(workbook);
    const stale = await call(handler, { title: "Budget", path: workbook, baseVersion: "0".repeat(64), edits: [{ op: "set", cell: "Data!A1", v: 9 }] });
    assert.equal(stale.body?.data, undefined);
    assert.equal(await readWorkbook(workbook), contentBefore);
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

  it("refuses a body that is not an object", async () => {
    const refused = await call(handler, "not a call");
    assert.equal(refused.status, 500);
  });
});
