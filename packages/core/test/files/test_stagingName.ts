import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { writeFileAtomic, writeFileAtomicSync } from "../../src/files/atomic.ts";
import { stagingNameFor } from "../../src/files/stagingName.ts";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";

const MAX_NAME_BYTES = 255;
const nameOf = (length: number): string => `${"a".repeat(length - ".json".length)}.json`;

describe("staging names", () => {
  let dir = "";
  before(() => {
    dir = realpathSync.native(mkdtempSync(path.join(tmpdir(), "staging-")));
  });
  after(() => {
    configureWorkspaceBoundary(null);
    rmSync(dir, { recursive: true, force: true });
  });

  it("is fresh each time, ends in .tmp and never exceeds the limit", () => {
    ["a", nameOf(237), nameOf(238), nameOf(239), nameOf(255), "あ".repeat(85)].forEach((leaf) => {
      const names = [stagingNameFor(leaf), stagingNameFor(leaf)];
      assert.notEqual(names[0], names[1]);
      names.forEach((name) => {
        assert.match(name, /\.[0-9a-f]+\.tmp$/);
        assert.ok(Buffer.byteLength(name) <= MAX_NAME_BYTES);
      });
    });
    assert.ok(stagingNameFor("note.md").startsWith("note.md."));
  });

  [false, true].forEach((bounded) => {
    it(`writes the longest name the filesystem accepts (${bounded ? "inside a boundary" : "no boundary"})`, async () => {
      configureWorkspaceBoundary(bounded ? { root: dir, enforced: () => true } : null);
      // Windows also limits the whole path, so the name there is only as long as the staging suffix needs.
      const file = path.join(dir, nameOf(process.platform === "win32" ? 100 : MAX_NAME_BYTES));
      await writeFileAtomic(file, "async");
      assert.equal(readFileSync(file, "utf-8"), "async");
      writeFileAtomicSync(file, "sync");
      assert.equal(readFileSync(file, "utf-8"), "sync");
      assert.deepEqual(readdirSync(dir), [path.basename(file)]);
    });
  });
});
