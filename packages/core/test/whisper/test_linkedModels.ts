// With the workspace boundary enforced, neither a download nor a transcription writes through a link.
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { lutimesSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
  it("removes an abandoned partial file, and only the link when it is one", { skip: process.platform === "win32" }, async () => {
    const theirs = path.join(outside, "theirs.txt");
    writeFileSync(theirs, "precious");
    mkdirSync(modelsDir);
    const abandoned = `${modelFilePath(modelsDir, "base")}.partial`;
    const inProgress = `${modelFilePath(modelsDir, "base")}.other.partial`;
    symlinkSync(theirs, abandoned);
    lutimesSync(abandoned, new Date(0), new Date(0));
    writeFileSync(inProgress, "still downloading");
    const downloader = createModelDownloader(modelsDir);
    await downloader.ensure("base");
    assert.match(downloader.getStatus("base").error ?? "", /smaller than expected/);
    assert.equal(readFileSync(theirs, "utf-8"), "precious");
    assert.deepEqual(readdirSync(modelsDir), [path.basename(inProgress)]);
  });

  it("reports an error, not ready, when the models folder is pointed elsewhere during the download", async () => {
    const first = path.join(path.dirname(modelsDir), "first");
    const second = path.join(path.dirname(modelsDir), "second");
    mkdirSync(first);
    mkdirSync(second);
    symlinkSync(first, modelsDir, "junction");
    globalThis.fetch = async () => {
      rmSync(modelsDir, { recursive: true, force: true });
      symlinkSync(second, modelsDir, "junction");
      return new Response(new Uint8Array(1024));
    };
    const downloader = createModelDownloader(modelsDir);
    await downloader.ensure("base");
    assert.match(downloader.getStatus("base").error ?? "", /models folder changed/);
    assert.deepEqual([readdirSync(first), readdirSync(second)], [[], []]);
  });

  it("downloads and transcribes nothing through a linked folder", async () => {
    symlinkSync(outside, modelsDir, "junction");
    const downloader = createModelDownloader(modelsDir);
    await downloader.ensure("base");
    assert.match(downloader.getStatus("base").error ?? "", /outside the workspace/);
    const request = { base64: "AAAA", mimeType: "audio/webm", language: "en", model: "base" } as const;
    await assert.rejects(createWhisper({ modelsDir }).transcribe(request), { name: "WorkspaceEscapeError" });
    assert.deepEqual(readdirSync(outside), []);
  });
});
