// `mermaidRender.ts` deliberately renders with mermaid 13's own appearance
// (#3890). Any `theme` / `layout` / `look` key in its `initialize` call would
// silently restyle every diagram users already have, so adding one has to be a
// visible change to this test, not a side effect of an edit. A browser is too
// heavy for this suite; this pins the source instead.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SOURCE = join(process.cwd(), "packages", "markdown-utils", "src", "markdown", "mermaidRender.ts");

const APPEARANCE_KEYS = ["theme", "layout", "look"] as const;

function initializeCall(): string {
  const src = readFileSync(SOURCE, "utf8");
  const match = /mermaid\.initialize\(\{[^}]*\}\)/.exec(src);
  assert.ok(match, "mermaidRender.ts no longer calls mermaid.initialize({ ... })");
  return match[0];
}

describe("mermaid appearance", () => {
  APPEARANCE_KEYS.forEach((key) => {
    it(`leaves \`${key}\` to mermaid 13's default`, () => {
      assert.doesNotMatch(initializeCall(), new RegExp(`\\b${key}\\s*:`));
    });
  });

  it("still drives rendering itself and keeps label sanitising on", () => {
    const call = initializeCall();
    assert.match(call, /startOnLoad:\s*false/);
    assert.match(call, /securityLevel:\s*"strict"/);
  });
});
