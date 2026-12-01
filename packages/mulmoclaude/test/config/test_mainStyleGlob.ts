import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";

// `import.meta.glob` matching nothing is not an error in Vite: the plugin
// stylesheets main.ts pulls in just stop loading. A relative pattern that
// points one directory too high or low does exactly that, so each one has to
// match at least one file from where main.ts sits.
const SRC_DIR = path.resolve(import.meta.dirname, "..", "..", "src");
const MAIN_TS = readFileSync(path.join(SRC_DIR, "main.ts"), "utf8");

const globPatterns = (source: string): string[] =>
  [...source.matchAll(/import\.meta\.glob\(\s*\[([^\]]*)\]/g)].flatMap((call) => [...(call[1] ?? "").matchAll(/"([^"]+)"/g)].map((quoted) => quoted[1] ?? ""));

describe("main.ts stylesheet globs", () => {
  const patterns = globPatterns(MAIN_TS);

  it("declares at least one pattern", () => {
    assert.ok(patterns.length > 0, "no import.meta.glob pattern found in main.ts — the parser or the file changed shape");
  });

  for (const pattern of patterns) {
    it(`${pattern} matches a file`, () => {
      assert.ok(globSync(pattern, { cwd: SRC_DIR }).length > 0, `${pattern} matches nothing from ${SRC_DIR}`);
    });
  }
});
