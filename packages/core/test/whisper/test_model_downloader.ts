import { describe, it, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import { createModelDownloader, isPartialOf, WHISPER_MODELS, modelFilePath, type WhisperModelName } from "../../src/whisper/models.ts";

// Drive the module-scope `downloadModel` / `streamToFile` through the only
// public seam (`createModelDownloader().ensure`), stubbing `globalThis.fetch`
// and writing into a throwaway temp dir. "base" is the smallest registered
// model; its multi-hundred-MB size floor is what every failure path here trips.
const MODEL: WhisperModelName = "base";

const originalFetch = globalThis.fetch;
const LIST_ONLY = 0o444;
const OWNER_ALL = 0o700;
const tempDirs: string[] = [];

function makeModelsDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "whisper-models-"));
  tempDirs.push(dir);
  return dir;
}

const partialsIn = (dir: string): string[] => readdirSync(dir).filter((name) => isPartialOf(path.basename(modelFilePath(dir, MODEL)), name));

const flushMicrotasks = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

function streamFromController(): { body: ReadableStream<Uint8Array>; push: (bytes: number) => void; close: () => void } {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(streamController) {
      controller = streamController;
    },
  });
  return { body, push: (bytes) => controller.enqueue(new Uint8Array(bytes)), close: () => controller.close() };
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  // maxRetries: the stall-abort test's async partial-file cleanup can still
  // be mid-flight here; a file reappearing while rm walks the dir throws a
  // transient ENOTEMPTY (seen on CI). rmSync retries exactly that class.
  tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
});

describe("createModelDownloader.ensure — download orchestration", () => {
  it("rejects and cleans up a body below the size floor", async () => {
    globalThis.fetch = async () => new Response(new Uint8Array(1024));
    const dir = makeModelsDir();
    const downloader = createModelDownloader(dir);

    await downloader.ensure(MODEL);

    const status = downloader.getStatus(MODEL);
    assert.equal(status.state, "error");
    assert.match(status.error ?? "", /smaller than expected/);
    assert.deepEqual(partialsIn(dir), []);
    assert.equal(existsSync(modelFilePath(dir, MODEL)), false);
  });

  it("reports an HTTP error without creating a partial file", async () => {
    globalThis.fetch = async () => new Response(null, { status: 503 });
    const dir = makeModelsDir();
    const downloader = createModelDownloader(dir);

    await downloader.ensure(MODEL);

    const status = downloader.getStatus(MODEL);
    assert.equal(status.state, "error");
    assert.match(status.error ?? "", /HTTP 503/);
    assert.deepEqual(partialsIn(dir), []);
  });

  // Read-only folders stop neither Windows nor a root user.
  it("reports the HTTP error when the models folder cannot be entered", { skip: process.platform === "win32" || process.getuid?.() === 0 }, async () => {
    globalThis.fetch = async () => new Response(null, { status: 503 });
    const dir = makeModelsDir();
    chmodSync(dir, LIST_ONLY);
    try {
      const downloader = createModelDownloader(dir);
      await downloader.ensure(MODEL);
      assert.match(downloader.getStatus(MODEL).error ?? "", /HTTP 503/);
    } finally {
      chmodSync(dir, OWNER_ALL);
    }
  });

  it("publishes fractional progress while streaming a known content length", { timeout: 10_000 }, async (ctx) => {
    const total = 40_000;
    const source = streamFromController();
    globalThis.fetch = async () => new Response(source.body, { headers: { "content-length": String(total) } });
    const dir = makeModelsDir();
    const downloader = createModelDownloader(dir);

    const done = downloader.ensure(MODEL);
    try {
      source.push(10_000);
      while (downloader.getStatus(MODEL).progress === 0) {
        ctx.signal.throwIfAborted();
        await flushMicrotasks();
      }

      const mid = downloader.getStatus(MODEL);
      assert.equal(mid.state, "downloading");
      assert.ok(mid.progress !== undefined && mid.progress > 0 && mid.progress < 1, `progress ${mid.progress} should be a fraction`);
    } finally {
      source.close();
      await done;
    }
  });

  const BEFORE_FIRST_BYTE = "before the first byte";
  [BEFORE_FIRST_BYTE, "while the body arrives"].forEach((moment) => {
    // Windows does not rename a folder holding an open file.
    it(
      `writes nothing outside when the folder comes to lead there ${moment}`,
      { skip: process.platform === "win32" && moment !== BEFORE_FIRST_BYTE },
      async () => {
        const root = realpathSync.native(makeModelsDir());
        const outside = makeModelsDir();
        const dir = path.join(root, "models");
        const swap = (): void => {
          renameSync(dir, path.join(root, "moved"));
          symlinkSync(outside, dir, "junction");
        };
        const pull = (controller: ReadableStreamDefaultController<Uint8Array>): void => {
          if (moment !== BEFORE_FIRST_BYTE) swap();
          controller.enqueue(new Uint8Array(WHISPER_MODELS[MODEL].minBytes));
          controller.close();
        };
        globalThis.fetch = async () => {
          if (moment === BEFORE_FIRST_BYTE) swap();
          return new Response(new ReadableStream<Uint8Array>({ pull }, { highWaterMark: 0 }));
        };
        configureWorkspaceBoundary({ root, enforced: () => true });
        const downloader = createModelDownloader(dir);
        try {
          await downloader.ensure(MODEL);
        } finally {
          configureWorkspaceBoundary(null);
        }
        assert.match(downloader.getStatus(MODEL).error ?? "", /outside the workspace|models folder changed/);
        assert.deepEqual(readdirSync(outside), []);
      },
    );
  });

  it("does not start a second download while one is already in flight", async () => {
    let fetchCalls = 0;
    const source = streamFromController();
    globalThis.fetch = async () => {
      fetchCalls += 1;
      return new Response(source.body, { headers: { "content-length": "1024" } });
    };
    const dir = makeModelsDir();
    const downloader = createModelDownloader(dir);

    const first = downloader.ensure(MODEL);
    await downloader.ensure(MODEL);
    assert.equal(fetchCalls, 1);

    source.close();
    await first;
  });

  it("keeps two downloaders of one folder apart", { timeout: 10_000 }, async (ctx) => {
    const sources = [streamFromController(), streamFromController()];
    const bodies = sources.map(({ body }) => body);
    globalThis.fetch = async () => new Response(bodies.shift());
    const dir = makeModelsDir();
    const downloaders = [createModelDownloader(dir), createModelDownloader(dir)];
    const running = downloaders.map((downloader) => downloader.ensure(MODEL));
    try {
      sources.forEach(({ push }) => push(64));
      while (readdirSync(dir).length < downloaders.length) {
        ctx.signal.throwIfAborted();
        await flushMicrotasks();
      }
    } finally {
      sources.forEach(({ close }) => close());
      await Promise.all(running);
    }
    downloaders.forEach((downloader) => assert.match(downloader.getStatus(MODEL).error ?? "", /smaller than expected/));
    assert.deepEqual(readdirSync(dir), []);
  });

  const requestEnd = { signal: null as AbortSignal | null };
  const respond = (body: ReadableStream<Uint8Array>): void => {
    globalThis.fetch = async (_input, init) => {
      requestEnd.signal = init?.signal ?? null;
      return new Response(body);
    };
  };

  it("reports a stream that errors and ends the request", async () => {
    respond(new ReadableStream({ start: (controller) => controller.error(new Error("stream died")) }));
    const dir = makeModelsDir();
    const downloader = createModelDownloader(dir);
    await downloader.ensure(MODEL);
    assert.deepEqual(downloader.getStatus(MODEL), { state: "error", error: "stream died" });
    assert.equal(requestEnd.signal?.aborted, true);
    assert.deepEqual(readdirSync(dir), []);
  });

  it("reports a file it cannot open and ends the request", async () => {
    const dir = path.join(makeModelsDir(), "models");
    globalThis.fetch = async (_input, init) => {
      requestEnd.signal = init?.signal ?? null;
      rmSync(dir, { recursive: true });
      return new Response(streamFromController().body);
    };
    const downloader = createModelDownloader(dir);
    await downloader.ensure(MODEL);
    assert.match(downloader.getStatus(MODEL).error ?? "", /ENOENT/);
    assert.equal(requestEnd.signal?.aborted, true);
  });

  it("recognises only the partial names it gives out", () => {
    const uuid = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const mine = ["m.bin.partial", `m.bin.${uuid}.partial`];
    const theirs = ["m.bin.backup.partial", "m.bin", "m.bin.partial.old", `m.bin.${uuid}x.partial`, `m.bin${uuid}.partial`, "other.bin.partial"];
    // Ids `randomUUID()` never gives: the nil id, another version, another variant.
    theirs.push(
      "m.bin.00000000-0000-0000-0000-000000000000.partial",
      "m.bin.0f8fad5b-d9cb-169f-a165-70867728950e.partial",
      "m.bin.0f8fad5b-d9cb-469f-c165-70867728950e.partial",
    );
    assert.deepEqual(
      [...mine, ...theirs].filter((name) => isPartialOf("m.bin", name)),
      mine,
    );
  });

  it("aborts a stalled download once the stall timeout elapses", async (ctx) => {
    mock.timers.enable({ apis: ["setTimeout"] });
    ctx.after(() => mock.timers.reset());

    globalThis.fetch = async (_input, init) => {
      const signal = init?.signal;
      const stalled = new ReadableStream<Uint8Array>({
        start(controller) {
          signal?.addEventListener("abort", () => controller.error(new Error("stalled")));
        },
      });
      return new Response(stalled, { headers: { "content-length": "1024" } });
    };
    const dir = makeModelsDir();
    const downloader = createModelDownloader(dir);

    const done = downloader.ensure(MODEL);
    await flushMicrotasks();
    await flushMicrotasks();
    mock.timers.tick(60_000);
    await done;

    const status = downloader.getStatus(MODEL);
    assert.equal(status.state, "error");
    assert.equal(existsSync(modelFilePath(dir, MODEL)), false);
    assert.deepEqual(partialsIn(dir), []);
  });
});
