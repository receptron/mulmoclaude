import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { editedWorkbookPath, isSpreadsheetCreateCall, isSpreadsheetEditCall } from "../../../server/plugins/spreadsheet-call.js";

const SAVED = "artifacts/spreadsheets/2026/12/abc.json";

describe("isSpreadsheetEditCall / isSpreadsheetCreateCall", () => {
  it("a call naming a saved workbook by path is an edit, not a create", () => {
    const call = { title: "B", path: SAVED, edits: [{ op: "set", cell: "A1", v: 1 }] };
    assert.equal(isSpreadsheetEditCall(call), true);
    assert.equal(isSpreadsheetCreateCall(call), false);
  });

  it("a call without path is a create", () => {
    const call = { title: "B", sheets: [{ name: "S", data: [[1]] }] };
    assert.equal(isSpreadsheetEditCall(call), false);
    assert.equal(isSpreadsheetCreateCall(call), true);
  });

  it("any defined path routes to the edit executor, which refuses a malformed one itself", () => {
    [null, "", 3, "../x.json"].forEach((path) => {
      assert.equal(isSpreadsheetEditCall({ title: "B", path }), true, `path=${String(path)}`);
    });
  });

  it("a body that is not an object is neither", () => {
    [undefined, null, "x", 1, [], [{ path: SAVED }]].forEach((body) => {
      assert.equal(isSpreadsheetEditCall(body), false, JSON.stringify(body));
      assert.equal(isSpreadsheetCreateCall(body), false, JSON.stringify(body));
    });
  });
});

describe("editedWorkbookPath", () => {
  it("is the saved path when the edit wrote it", () => {
    assert.equal(editedWorkbookPath({ sheets: SAVED }), SAVED);
  });

  it("is undefined when the edit wrote nothing or returned the workbook inline", () => {
    assert.equal(editedWorkbookPath(undefined), undefined);
    assert.equal(editedWorkbookPath({ sheets: [] }), undefined);
    assert.equal(editedWorkbookPath({ sheets: [{ name: "S", data: [] }] }), undefined);
  });
});
