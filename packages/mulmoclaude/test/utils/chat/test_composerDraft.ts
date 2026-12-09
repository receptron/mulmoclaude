import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { appendToComposer, canDraftIntoComposer } from "../../../src/utils/chat/composerDraft.ts";

describe("appendToComposer", () => {
  it("uses the draft as-is when the composer is empty", () => {
    assert.equal(appendToComposer("", "diff"), "diff");
  });

  it("treats a whitespace-only composer as empty", () => {
    assert.equal(appendToComposer("  \n ", "diff"), "diff");
  });

  it("keeps what the user typed and adds the draft after a blank line", () => {
    assert.equal(appendToComposer("please also", "diff"), "please also\n\ndiff");
  });

  it("does not stack blank lines after trailing whitespace", () => {
    assert.equal(appendToComposer("please also\n\n", "diff"), "please also\n\ndiff");
  });
});

describe("canDraftIntoComposer", () => {
  it("allows presentDocument", () => {
    assert.equal(canDraftIntoComposer("presentDocument"), true);
  });

  it("refuses other views, including unknown ones", () => {
    assert.equal(canDraftIntoComposer("presentHtml"), false);
    assert.equal(canDraftIntoComposer(""), false);
  });
});
