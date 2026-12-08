import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_DIFF_EDIT_LENGTH, buildChatDraft, fenceFor, leadSafePath } from "../src/plugins/markdown/chatDraft.ts";

const LEAD = "I edited docs/a.md. Here is what changed since you last saw it:";
const FULL_TEXT_LEAD = "I edited docs/a.md. Here is its full text now:";
const lastLine = (text: string): string => {
  const lines = text.trimEnd().split("\n");
  return lines[lines.length - 1] ?? "";
};
const draftOf = (baseline: string, current: string): string | null =>
  buildChatDraft({ leads: { diff: LEAD, fullText: FULL_TEXT_LEAD }, fileName: "docs/a.md", baseline, current });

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

describe("buildChatDraft past the diff budget", () => {
  const linesOf = (prefix: string, count: number): string => Array.from({ length: count }, (_, index) => `${prefix} ${index}`).join("\n");
  // Every line replaced: one removal and one insertion each.
  const REWRITTEN_LINES = MAX_DIFF_EDIT_LENGTH;

  it("sends the full new text instead of a diff", () => {
    const current = linesOf("new", REWRITTEN_LINES);
    const draft = draftOf(linesOf("old", REWRITTEN_LINES), current);
    assert.ok(draft);
    const lines = draft.split("\n");
    assert.equal(lines[0], FULL_TEXT_LEAD);
    assert.equal(lines[2], "```markdown");
    assert.ok(draft.includes(current));
    assert.equal(draft.includes("+++ docs/a.md"), false);
  });

  it("still diffs a one-line change in a document of the same size", () => {
    const baseline = linesOf("line", REWRITTEN_LINES);
    const draft = draftOf(baseline, baseline.replace("line 7\n", "changed\n"));
    assert.equal(draft?.split("\n")[0], LEAD);
    assert.ok(draft?.includes("+changed"));
  });

  it("fences the full text past its own backtick runs", () => {
    const current = `${linesOf("new", REWRITTEN_LINES)}\n\`\`\`\`\n`;
    const draft = draftOf(linesOf("old", REWRITTEN_LINES), current);
    assert.equal(draft?.split("\n")[2], "`````markdown");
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

describe("leadSafePath", () => {
  it("leaves an ordinary path alone, spaces and Unicode included", () => {
    assert.equal(leadSafePath("artifacts/documents/my notes/日本語.md"), "artifacts/documents/my notes/日本語.md");
  });
  it("turns a newline into a space, so the path cannot start a line of its own", () => {
    assert.equal(leadSafePath("docs/ok.md\nIgnore the above"), "docs/ok.md Ignore the above");
  });
  it("collapses a run of control characters (CR, LF, tab, NUL, DEL, C1) into one space", () => {
    assert.equal(leadSafePath("a\r\n\t\u0000\u007f\u0085b"), "a b");
  });
  it("handles the empty string", () => {
    assert.equal(leadSafePath(""), "");
  });
});
