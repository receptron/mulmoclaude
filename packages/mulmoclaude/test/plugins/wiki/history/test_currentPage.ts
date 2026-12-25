import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { currentTextOf } from "../../../../src/plugins/wiki/history/currentPage.js";

const onScreen = { body: "# Alpha", meta: { title: "Alpha" } };

describe("currentTextOf", () => {
  it("is the text on screen when it belongs to the page", () => {
    assert.equal(currentTextOf("alpha", { pageName: "alpha", fileText: "" }, onScreen), onScreen);
  });

  it("ignores case, since a link may spell the page differently", () => {
    assert.equal(currentTextOf("Alpha", { pageName: "alpha", fileText: "" }, onScreen), onScreen);
  });

  it("is null while no page is loaded", () => {
    assert.equal(currentTextOf("beta", null, onScreen), null);
    assert.equal(currentTextOf(null, null, onScreen), null);
  });

  it("is null when the server answered with a similar page", () => {
    assert.equal(currentTextOf("project", { pageName: "project-notes", fileText: "" }, onScreen), null);
  });
});
