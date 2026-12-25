import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { editablePage } from "../../../src/plugins/wiki/editablePage.js";

describe("editablePage", () => {
  it("is the current page when its own text is loaded", () => {
    assert.equal(editablePage({ action: "page", contentSlug: "alpha", currentSlug: "alpha" }), "alpha");
  });

  it("is null while the text on screen belongs to another page", () => {
    assert.equal(editablePage({ action: "page", contentSlug: "alpha", currentSlug: "beta" }), null);
  });

  it("is null when either page is unknown", () => {
    assert.equal(editablePage({ action: "page", contentSlug: null, currentSlug: "beta" }), null);
    assert.equal(editablePage({ action: "page", contentSlug: "alpha", currentSlug: null }), null);
    assert.equal(editablePage({ action: "page", contentSlug: null, currentSlug: null }), null);
  });

  it("is null outside the live page view", () => {
    ["index", "log", "lint_report", "graph", "page-edit"].forEach((action) => {
      assert.equal(editablePage({ action, contentSlug: "alpha", currentSlug: "alpha" }), null, action);
    });
  });
});
