import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

// CI runs `test:coverage`, developers run `test`. When their file globs differ,
// a test can pass locally and never run in CI (#3715), so they must name the same set.
const ROOT = path.resolve(import.meta.dirname, "..", "..");
const SCRIPTS: Record<string, string> = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts;

const testGlobs = (command: string | undefined): string[] =>
  (command ?? "")
    .split(/\s+/)
    .filter((word) => word.endsWith("test_*.ts"))
    .sort();

describe("root test script globs", () => {
  it("finds globs in both scripts", () => {
    assert.ok(testGlobs(SCRIPTS.test).length > 0, "no test_*.ts glob in `test` — the parser or the script changed shape");
  });

  it("runs the same test files under `test` and `test:coverage`", () => {
    assert.deepEqual(testGlobs(SCRIPTS["test:coverage"]), testGlobs(SCRIPTS.test));
  });
});
