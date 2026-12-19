// With the workspace boundary enforced, neither a download nor a transcription writes through a link.
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import { createModelDownloader, modelFilePath } from "../../src/whisper/models.ts";
import { createWhisper } from "../../src/whisper/whisper.ts";

const originalFetch = globalThis.fetch;
let base = "";
let modelsDir = "";
let outside = "";

beforeEach(() => {
  base = realpathSync.native(mkdtempSync(path.join(tmpdir(), "linked-models-")));
  const root = path.join(base, "ws");
  modelsDir = path.join(root, "models");
  outside = path.join(base, "outside");
  mkdirSync(root);
  mkdirSync(outside);
  configureWorkspaceBoundary({ root, enforced: () => true });
  globalThis.fetch = async () => new Response(new Uint8Array(1024));
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  configureWorkspaceBoundary(null);
  rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

describe("whisper model folder", () => {
  it("leaves the target of a link at the partial file's name alone", async () => {
    const theirs = path.join(outside, "theirs.txt");
    writeFileSync(theirs, "precious");
    mkdirSync(modelsDir);
    symlinkSync(theirs, `${modelFilePath(modelsDir, "base")}.partial`);
    const downloader = createModelDownloader(modelsDir);
    await downloader.ensure("base");
    assert.equal(readFileSync(theirs, "utf-8"), "precious");
    assert.match(downloader.getStatus("base").error ?? "", /smaller than expected/);
  });

  it("downloads and transcribes nothing through a linked folder", async () => {
    symlinkSync(outside, modelsDir, "junction");
    await createModelDownloader(modelsDir).ensure("base");
    const request = { base64: "AAAA", mimeType: "audio/webm", language: "en", model: "base" } as const;
    await assert.rejects(createWhisper({ modelsDir }).transcribe(request), { name: "WorkspaceEscapeError" });
    assert.deepEqual(readdirSync(outside), []);
  });
});
