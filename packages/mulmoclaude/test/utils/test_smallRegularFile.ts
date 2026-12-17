// A small config file read that can never block or run away (#3865).

import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readSmallRegularFile } from "../../server/utils/files/smallRegularFile.js";
import { ONE_SECOND_MS } from "../../server/utils/time.js";

const MAX_BYTES = 64;
const FIFO_DEADLINE_MS = 10 * ONE_SECOND_MS;
const MODULE_URL = pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../server/utils/files/smallRegularFile.ts")).href;
const TSX_LOADER_URL = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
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

  // In a child with a deadline the parent enforces: a blocking open would stop this
  // runner's own event loop, so its test timeout could never fire.
  it("refuses a FIFO with no writer at once", { skip: process.platform === "win32" }, () => {
    const fifo = path.join(root, "fifo");
    execFileSync("mkfifo", [fifo]);
    const probe = `const { readSmallRegularFile } = await import(${JSON.stringify(MODULE_URL)}); process.stdout.write(readSmallRegularFile(${JSON.stringify(fifo)}, 64).kind);`;
    const kind = execFileSync(process.execPath, ["--import", TSX_LOADER_URL, "--input-type=module", "-e", probe], {
      encoding: "utf-8",
      timeout: FIFO_DEADLINE_MS,
    });
    assert.equal(kind, "refused");
  });
});
