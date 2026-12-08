import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildChatDraft, fenceFor } from "../src/plugins/markdown/chatDraft.ts";

const LEAD = "I edited docs/a.md. Here is what changed since you last saw it:";
const lastLine = (text: string): string => {
  const lines = text.trimEnd().split("\n");
  return lines[lines.length - 1] ?? "";
};
const draftOf = (baseline: string, current: string): string | null => buildChatDraft({ lead: LEAD, fileName: "docs/a.md", baseline, current });

describe("buildChatDraft", () => {
  it("returns null when nothing changed", () => {
    assert.equal(draftOf("# Title\n\nBody\n", "# Title\n\nBody\n"), null);
  });

  it("treats a CRLF baseline and an LF buffer with the same lines as unchanged", () => {
    assert.equal(draftOf("# Title\r\n\r\nBody\r\n", "# Title\n\nBody\n"), null);
  });

  it("puts the lead line first and a fenced unified diff under it", () => {
    const draft = draftOf("a\nb\nc\n", "a\nB\nc\n");
    assert.ok(draft);
    const lines = draft.split("\n");
    assert.equal(lines[0], LEAD);
    assert.equal(lines[1], "");
    assert.equal(lines[2], "```diff");
    assert.ok(lines.includes("--- docs/a.md"));
    assert.ok(lines.includes("+++ docs/a.md"));
    assert.ok(lines.includes("-b"));
    assert.ok(lines.includes("+B"));
    assert.equal(lastLine(draft), "```");
  });

  it("shows an added last line without a trailing newline", () => {
    const draft = draftOf("a\n", "a\nadded");
    assert.ok(draft?.includes("+added"));
  });

  it("reports a document emptied of everything", () => {
    const draft = draftOf("only line\n", "");
    assert.ok(draft?.includes("-only line"));
  });

  it("fences the diff past any backtick run in the document", () => {
    const draft = draftOf("text\n", "text\n```js\ncode\n```\n");
    assert.ok(draft);
    const fence = (draft.split("\n")[2] ?? "").replace("diff", "");
    assert.ok(fence.length > 3, fence);
    assert.equal(lastLine(draft), fence);
  });
});

describe("fenceFor", () => {
  it("is three backticks when the body has none", () => {
    assert.equal(fenceFor("plain"), "```");
  });

  it("is three backticks when the longest run is shorter", () => {
    assert.equal(fenceFor("a `b` c ``d``"), "```");
  });

  it("is one longer than the longest run", () => {
    assert.equal(fenceFor("x ```` y ``` z"), "`````");
  });

  it("handles an empty body", () => {
    assert.equal(fenceFor(""), "```");
  });
});
