import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { documentDirOf } from "../src/files/documentDir.js";
import { rewriteMarkdownImageRefs } from "../src/image/rewriteMarkdownImageRefs.js";

describe("documentDirOf", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["page.md", ""],
    ["", ""],
    ["/page.md", "/"],
    ["\\page.md", "/"],
    ["/docs/page.md", "/docs"],
    ["docs/page.md", "docs"],
    ["docs\\guide\\notes.md", "docs/guide"],
    ["docs/guide/", "docs/guide"],
    ["/", "/"],
    ["//page.md", "/"],
  ];
  for (const [input, expected] of cases) {
    it(`${JSON.stringify(input)} -> ${JSON.stringify(expected)}`, () => {
      assert.equal(documentDirOf(input), expected);
    });
  }
});

describe("documentDirOf as the basePath for image refs", () => {
  const rewrittenSrc = (documentPath: string, ref: string): string => {
    const html = rewriteMarkdownImageRefs(`![a](${ref})`, documentDirOf(documentPath));
    const encodedPath = /path=([^)"\s]+)/.exec(html)?.[1];
    assert.ok(encodedPath, `no rewritten src in ${html}`);
    return decodeURIComponent(encodedPath);
  };

  it("keeps a relative image of a root-level document at the filesystem root", () => {
    assert.equal(rewrittenSrc("/page.md", "./a.png"), "/a.png");
    assert.equal(rewrittenSrc("/page.md", "img/a.png"), "/img/a.png");
  });

  it("leaves the workspace-relative and nested cases as they were", () => {
    assert.equal(rewrittenSrc("page.md", "./a.png"), "a.png");
    assert.equal(rewrittenSrc("/docs/page.md", "./a.png"), "/docs/a.png");
    assert.equal(rewrittenSrc("docs/page.md", "../a.png"), "a.png");
  });
});
