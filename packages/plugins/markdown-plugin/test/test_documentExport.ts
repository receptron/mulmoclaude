import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { documentBaseDirOf, documentPdfOptions } from "../src/plugins/markdown/documentExport";

describe("documentBaseDirOf", () => {
  it("gives the folder of a file-backed document", () => {
    assert.equal(documentBaseDirOf({ markdown: "# x", docPath: "docs/guide/page.md" }), "docs/guide");
    assert.equal(documentBaseDirOf({ markdown: "# x", docPath: "/Users/me/notes/page.md" }), "/Users/me/notes");
    assert.equal(documentBaseDirOf({ markdown: "# x", docPath: "/page.md" }), "/");
    assert.equal(documentBaseDirOf({ markdown: "# x", docPath: "README.md" }), "");
  });

  it("is undefined for inline content", () => {
    assert.equal(documentBaseDirOf({ markdown: "# just text" }), undefined);
    assert.equal(documentBaseDirOf(undefined), undefined);
  });
});

describe("documentPdfOptions", () => {
  it("sends the document's folder, so the PDF resolves images where the preview does", () => {
    const options = documentPdfOptions({ markdown: "# x", docPath: "/Users/me/notes/page.md" }, "![a](./a.png)", "page");
    assert.deepEqual(options, { markdown: "![a](./a.png)", filename: "page", baseDir: "/Users/me/notes" });
  });

  it("leaves the folder out for inline content, so the host's default applies", () => {
    const options = documentPdfOptions({ markdown: "# just text" }, "# just text", "doc");
    assert.equal(options.baseDir, undefined);
  });
});
