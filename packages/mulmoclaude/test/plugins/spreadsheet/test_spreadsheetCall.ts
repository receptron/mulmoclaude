import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { WriteConflictError, type FileOps } from "gui-chat-protocol";
import { isSpreadsheetToolCall, partialChangeReply, reportingChanges } from "../../../server/plugins/spreadsheet-call.js";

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

  it("reports a conditional write that stored the file, and not one that lost", async () => {
    const { files } = memoryFiles(undefined);
    const changed: string[] = [];
    const conditional: FileOps = {
      ...files,
      writeIf: async (rel) => {
        if (rel === "taken.csv") throw new WriteConflictError(rel);
        return { sha256: "stored" };
      },
    };
    const reporting = reportingChanges(conditional, (rel) => changed.push(rel));
    assert.deepEqual(await reporting.writeIf?.("a.csv", "1", "absent"), { sha256: "stored" });
    await assert.rejects(async () => reporting.writeIf?.("taken.csv", "1", "absent"), { name: "WriteConflictError" });
    assert.deepEqual(changed, ["a.csv"]);
  });

  it("offers no conditional write when the files have none", () => {
    assert.equal(reportingChanges(memoryFiles(undefined).files, () => {}).writeIf, undefined);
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

describe("partialChangeReply", () => {
  it("names the files already written before the reason", () => {
    const reply = partialChangeReply(new Error("export failed."), [SAVED, "artifacts/out.csv"]);
    assert.equal(
      reply.message,
      `Stopped partway. These files were already written, so do not repeat the change that wrote them: ${SAVED}, artifacts/out.csv. Then it failed: export failed.`,
    );
  });

  it("states a non-Error cause as text and carries no data", () => {
    const reply = partialChangeReply("boom", [SAVED]);
    assert.match(reply.message, /Then it failed: boom$/);
    assert.deepEqual(Object.keys(reply), ["message"]);
  });

  it("keeps every file name ahead of a long reason", () => {
    const LONG_REASON_CHARS = 1000;
    const reply = partialChangeReply(new Error("x".repeat(LONG_REASON_CHARS)), [SAVED, "artifacts/out.csv"]);
    assert.ok(reply.message.indexOf("artifacts/out.csv") < reply.message.indexOf("Then it failed"));
  });
});
