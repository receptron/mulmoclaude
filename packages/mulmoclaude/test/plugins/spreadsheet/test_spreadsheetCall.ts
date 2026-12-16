import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { FileOps } from "gui-chat-protocol";
import { failureAfterChanges, isSpreadsheetToolCall, reportingChanges } from "../../../server/plugins/spreadsheet-call.js";

const SAVED = "artifacts/spreadsheets/2026/12/abc.json";

describe("isSpreadsheetToolCall", () => {
  it("accepts a create and an edit call", () => {
    assert.equal(isSpreadsheetToolCall({ title: "B", sheets: [{ name: "S", data: [[1]] }] }), true);
    assert.equal(isSpreadsheetToolCall({ title: "B", path: SAVED, edits: [{ op: "set", cell: "A1", v: 1 }] }), true);
  });

  it("leaves a mixed or malformed call for the package to refuse", () => {
    assert.equal(isSpreadsheetToolCall({ title: "B", sheets: [], edits: [] }), true);
    assert.equal(isSpreadsheetToolCall({}), true);
  });

  it("refuses the View's load / save dispatch shapes", () => {
    assert.equal(isSpreadsheetToolCall({ kind: "loadSpreadsheet", path: SAVED }), false);
    assert.equal(isSpreadsheetToolCall({ kind: "saveSpreadsheet", path: SAVED, sheets: [] }), false);
  });

  it("refuses a body that is not a plain object", () => {
    [undefined, null, "x", 1, [], [{ path: SAVED }]].forEach((body) => {
      assert.equal(isSpreadsheetToolCall(body), false, JSON.stringify(body));
    });
  });
});

const memoryFiles = (failOn: string | undefined): { files: FileOps; disk: Map<string, string> } => {
  const disk = new Map<string, string>();
  const files: FileOps = {
    read: async (rel) => disk.get(rel) ?? "",
    readBytes: async () => new Uint8Array(),
    write: async (rel, content) => {
      if (rel === failOn) throw new Error(`cannot write ${rel}`);
      disk.set(rel, String(content));
    },
    readDir: async () => [],
    stat: async () => ({ mtimeMs: 0, size: 0 }),
    exists: async (rel) => disk.has(rel),
    unlink: async (rel) => {
      disk.delete(rel);
    },
  };
  return { files, disk };
};

describe("reportingChanges", () => {
  it("reports each write and delete once it has finished, in order", async () => {
    const { files, disk } = memoryFiles(undefined);
    const changed: string[] = [];
    const reporting = reportingChanges(files, (rel) => changed.push(rel));
    await reporting.write("a.json", "1");
    await reporting.write("b.csv", "2");
    await reporting.unlink("a.json");
    assert.deepEqual(changed, ["a.json", "b.csv", "a.json"]);
    assert.deepEqual([...disk.keys()], ["b.csv"]);
  });

  it("does not report a write that failed", async () => {
    const { files } = memoryFiles("b.csv");
    const changed: string[] = [];
    const reporting = reportingChanges(files, (rel) => changed.push(rel));
    await reporting.write("a.json", "1");
    await assert.rejects(reporting.write("b.csv", "2"), /cannot write b\.csv/);
    assert.deepEqual(changed, ["a.json"]);
  });

  it("passes reads through untouched", async () => {
    const { files } = memoryFiles(undefined);
    const changed: string[] = [];
    const reporting = reportingChanges(files, (rel) => changed.push(rel));
    await reporting.write("a.json", "1");
    assert.equal(await reporting.read("a.json"), "1");
    assert.equal(await reporting.exists("a.json"), true);
    assert.deepEqual(changed, ["a.json"]);
  });
});

describe("failureAfterChanges", () => {
  it("returns the cause unchanged when nothing was written", () => {
    const cause = new Error("bad");
    assert.equal(failureAfterChanges(cause, []), cause);
    assert.equal(failureAfterChanges("text", []), "text");
  });

  it("names the files already written, keeping the reason and the cause", () => {
    const cause = new Error("export failed.");
    const failure = failureAfterChanges(cause, [SAVED, "artifacts/out.csv"]);
    assert.ok(failure instanceof Error);
    assert.equal(failure.message, `export failed. These files were already written before it failed: ${SAVED}, artifacts/out.csv.`);
    assert.equal(failure.cause, cause);
  });

  it("states a non-Error cause as text", () => {
    const failure = failureAfterChanges("boom", [SAVED]);
    assert.ok(failure instanceof Error);
    assert.match(failure.message, /^boom These files/);
  });
});
