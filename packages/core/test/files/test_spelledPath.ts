import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { foldsDifferently } from "../../src/files/spelledPath.js";

const POSIX = /\//;
const WINDOWS = /[\\/]/;

describe("foldsDifferently", () => {
  it("accepts paths whose lexical fold matches the filesystem", () => {
    ["/ws/a/b.json", "ws/a", "a", "./a/b", "../a/b", "../../a", "/ws/./a", "/ws//a", "a/./b"].forEach((spelled) =>
      assert.equal(foldsDifferently(spelled, POSIX), false, spelled),
    );
  });

  it("refuses a `..` after a name, anywhere in the path", () => {
    ["/ws/link/../out", "/ws/file/../other", "a/../b", "./a/../b", "../a/../b", "/ws/a/b/../../c"].forEach((spelled) =>
      assert.equal(foldsDifferently(spelled, POSIX), true, spelled),
    );
  });

  it("refuses a last part that is no file name", () => {
    ["/ws/file/", "/ws/file/.", "/ws/file/..", "a/", ".", "..", "./"].forEach((spelled) => assert.equal(foldsDifferently(spelled, POSIX), true, spelled));
  });

  it("accepts the empty path; a bare root ends with a separator", () => {
    assert.equal(foldsDifferently("", POSIX), false);
    assert.equal(foldsDifferently("/", POSIX), true);
  });

  it("reads both separators on Windows", () => {
    assert.equal(foldsDifferently("C:\\ws\\link\\..\\out", WINDOWS), true);
    assert.equal(foldsDifferently("C:\\ws/a\\b.json", WINDOWS), false);
    assert.equal(foldsDifferently("C:\\ws\\file\\", WINDOWS), true);
    assert.equal(foldsDifferently("C:\\ws\\a\\b.json", POSIX), false);
  });
});
