import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { marked, type MarkedExtension } from "marked";
import { parseDocumentMarkdown, setDocumentMarkdownExtensions } from "../src/plugins/markdown/documentMarked.js";

const FENCE = "```";
const DOCUMENT = [
  "Energy $E=mc^2$",
  "",
  `${FENCE}mermaid`,
  "graph TD; A-->B",
  FENCE,
  "",
  `${FENCE}js`,
  "const a = 1;",
  FENCE,
  "",
  '<b class="overlay">raw</b>',
].join("\n");

const shoutingCode: MarkedExtension = { renderer: { codespan: ({ text }) => `<code data-host="1">${text}</code>` } };

afterEach(() => setDocumentMarkdownExtensions([]));

describe("parseDocumentMarkdown", () => {
  it("renders a document's formulas, diagrams, copy buttons and raw HTML its own way", () => {
    const html = parseDocumentMarkdown(DOCUMENT);
    assert.match(html, /data-math-pending/);
    assert.match(html, /<pre class="mermaid" data-mermaid-pending="1">/);
    assert.match(html, /<button/);
    assert.match(html, /<b>raw<\/b>/);
  });

  it("leaves the host's global marked as it was", () => {
    const before = marked.parse(DOCUMENT, { async: false });
    setDocumentMarkdownExtensions([shoutingCode]);
    parseDocumentMarkdown(DOCUMENT);
    assert.equal(marked.parse(DOCUMENT, { async: false }), before);
    assert.doesNotMatch(String(before), /data-math-pending|data-mermaid-pending/);
  });

  it("takes nothing from the host's global marked", () => {
    const own = parseDocumentMarkdown("`a`");
    marked.use(shoutingCode);
    try {
      assert.equal(parseDocumentMarkdown("`a`"), own);
    } finally {
      marked.setOptions(marked.getDefaults());
    }
  });

  it("applies the extensions the host hands over, and drops them when replaced", () => {
    setDocumentMarkdownExtensions([shoutingCode]);
    assert.match(parseDocumentMarkdown("`a`"), /data-host="1"/);
    setDocumentMarkdownExtensions([]);
    assert.doesNotMatch(parseDocumentMarkdown("`a`"), /data-host/);
  });

  it("lets no host extension undo the raw-HTML rule", () => {
    setDocumentMarkdownExtensions([{ renderer: { html: ({ text }) => text } }]);
    assert.doesNotMatch(parseDocumentMarkdown(DOCUMENT), /class="overlay"/);
  });
});
