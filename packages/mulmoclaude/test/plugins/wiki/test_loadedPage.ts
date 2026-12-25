import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadedPageOf } from "../../../src/plugins/wiki/loadedPage.js";

describe("loadedPageOf", () => {
  it("is the file the server read, not the name that was asked for", () => {
    assert.deepEqual(loadedPageOf({ action: "page", pageName: "project-notes" }, "project"), { pageName: "project-notes" });
  });

  it("falls back to the requested name when the response names none", () => {
    assert.deepEqual(loadedPageOf({ action: "page" }, "project"), { pageName: "project" });
    assert.equal(loadedPageOf({ action: "page" }, null), null);
  });

  it("is null for anything but a live page", () => {
    ["index", "log", "lint_report", "graph", "page-edit"].forEach((action) => {
      assert.equal(loadedPageOf({ action, pageName: "alpha" }, "alpha"), null, action);
    });
    assert.equal(loadedPageOf(undefined, "alpha"), null);
  });

  it("differs for two loads of the same page", () => {
    const data = { action: "page", pageName: "alpha" };
    assert.notEqual(loadedPageOf(data, "alpha"), loadedPageOf(data, "alpha"));
  });
});
