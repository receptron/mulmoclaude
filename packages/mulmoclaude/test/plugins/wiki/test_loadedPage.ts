import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadedPageOf } from "../../../src/plugins/wiki/loadedPage.js";

describe("loadedPageOf", () => {
  it("is the file the server read, not the name that was asked for", () => {
    assert.deepEqual(loadedPageOf({ action: "page", pageName: "project-notes", content: "# Notes" }, "project"), {
      pageName: "project-notes",
      fileText: "# Notes",
    });
  });

  it("falls back to the requested name when the response names none", () => {
    assert.deepEqual(loadedPageOf({ action: "page" }, "project"), { pageName: "project", fileText: "" });
    assert.equal(loadedPageOf({ action: "page" }, null), null);
  });

  it("is null for anything but a live page", () => {
    ["index", "log", "lint_report", "graph", "page-edit"].forEach((action) => {
      assert.equal(loadedPageOf({ action, pageName: "alpha" }, "alpha"), null, action);
    });
    assert.equal(loadedPageOf(undefined, "alpha"), null);
  });

  it("is null for a name that cannot be a page file, even when the requested one could", () => {
    ["", ".", "..", "a/b", "a\\b", "../alpha", "a\0b"].forEach((pageName) => {
      assert.equal(loadedPageOf({ action: "page", pageName }, "alpha"), null, JSON.stringify(pageName));
      assert.equal(loadedPageOf({ action: "page" }, pageName), null, JSON.stringify(pageName));
    });
  });

  it("differs for two loads of the same page", () => {
    const data = { action: "page", pageName: "alpha" };
    assert.notEqual(loadedPageOf(data, "alpha"), loadedPageOf(data, "alpha"));
  });
});
