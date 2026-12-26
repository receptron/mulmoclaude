// mermaid draws a formula in a label only while its maths plugin is registered,
// and reports a missing one as a warning on an otherwise successful render. So
// this runs the real mermaid through the shared renderer.

import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

let renderMermaidNodes: typeof import("@mulmoclaude/markdown-utils/markdown/mermaidRender").renderMermaidNodes;

before(async () => {
  const { window } = new JSDOM("<!doctype html><html><body></body></html>");
  ["window", "document", "DOMParser", "Node", "Element", "HTMLElement"].forEach((name) => {
    Reflect.set(globalThis, name, name === "window" ? window : Reflect.get(window, name));
  });
  ({ renderMermaidNodes } = await import("@mulmoclaude/markdown-utils/markdown/mermaidRender"));
});

async function draw(source: string): Promise<HTMLElement> {
  const host = document.createElement("div");
  const fence = document.createElement("pre");
  fence.className = "mermaid";
  fence.dataset.mermaidPending = "1";
  fence.textContent = source;
  host.append(fence);
  document.body.append(host);
  await renderMermaidNodes(host);
  return host;
}

describe("formulas in diagram labels", () => {
  it("are drawn, not shown as their TeX source", async () => {
    const plain = await draw('graph TD\n  A["x"] --> B["y"]');
    const formulas = await draw('graph TD\n  A["$$x^2$$"] --> B["$$\\frac{a}{b}$$"]');
    assert.equal(formulas.querySelectorAll(".mermaid-diagram svg").length, 1);
    assert.doesNotMatch(formulas.textContent ?? "", /\$\$|frac/);
    assert.ok(formulas.querySelectorAll("path").length > plain.querySelectorAll("path").length, "the glyphs are paths");
  });

  it("leave a price and invalid TeX readable", async () => {
    const host = await draw('graph TD\n  A["$5 and $6"] --> B["$$\\frac{$$"]');
    assert.equal(host.querySelectorAll(".mermaid-diagram svg").length, 1, "a failed render shows the same source in its error box");
    assert.match(host.textContent ?? "", /\$5 and \$6/);
    assert.match(host.textContent ?? "", /\$\$\\frac\{\$\$/);
  });
});
