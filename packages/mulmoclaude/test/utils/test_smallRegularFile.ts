// A small config file read that can never block or run away (#3865).

import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readSmallRegularFile } from "../../server/utils/files/smallRegularFile.js";

const MAX_BYTES = 64;
const root = mkdtempSync(path.join(tmpdir(), "small-regular-file-"));
after(() => rmSync(root, { recursive: true, force: true }));

describe("readSmallRegularFile", () => {
  it("reads a small file, and reports a missing one as absent", () => {
    writeFileSync(path.join(root, "a.json"), "{}");
    assert.deepEqual(readSmallRegularFile(path.join(root, "a.json"), MAX_BYTES), { kind: "text", text: "{}" });
    assert.deepEqual(readSmallRegularFile(path.join(root, "missing.json"), MAX_BYTES), { kind: "absent" });
  });

  it("refuses a directory and a file over the bound", () => {
    mkdirSync(path.join(root, "dir"));
    writeFileSync(path.join(root, "big.json"), "x".repeat(MAX_BYTES + 1));
    assert.equal(readSmallRegularFile(path.join(root, "dir"), MAX_BYTES).kind, "refused");
    assert.equal(readSmallRegularFile(path.join(root, "big.json"), MAX_BYTES).kind, "refused");
  });

  // Without O_NONBLOCK this open never returns, and the test times out instead of failing.
  it("refuses a FIFO with no writer at once", { skip: process.platform === "win32", timeout: 5000 }, () => {
    const fifo = path.join(root, "fifo");
    execFileSync("mkfifo", [fifo]);
    assert.equal(readSmallRegularFile(fifo, MAX_BYTES).kind, "refused");
  });
});
