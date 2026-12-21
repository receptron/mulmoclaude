// Whisper GGML model registry + on-disk management. The host injects the models
// directory (e.g. `{workspace}/models`); nothing here reads a host module.

import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { realpathSyncOrNull } from "../files/containment.js";
import { open } from "node:fs/promises";
import path from "node:path";
import { workspaceEntryPath, workspaceFolderPath } from "../files/workspaceBoundary.js";
import { errorMessage, NOOP_LOGGER, ONE_MINUTE_MS, type WhisperLogger } from "./internal.ts";

export interface WhisperModelSpec {
  /** GGML filename — identical on disk and in the Hugging Face repo. */
  readonly file: string;
  /** Download URL (Hugging Face whisper.cpp model repo). */
  readonly url: string;
  /** Conservative lower bound on the finished file size, in bytes — guards
   *  against a truncated transfer or an HTML error page saved as the model
   *  without pinning an exact checksum. */
  readonly minBytes: number;
}

const HF_BASE = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main";

// large-v3-turbo: strong accuracy, near-real-time on Apple Silicon with Metal.
// small/base are lighter fallbacks for low-RAM machines.
export const WHISPER_MODELS = {
  "large-v3-turbo": { file: "ggml-large-v3-turbo.bin", url: `${HF_BASE}/ggml-large-v3-turbo.bin`, minBytes: 1_000_000_000 },
  small: { file: "ggml-small.bin", url: `${HF_BASE}/ggml-small.bin`, minBytes: 300_000_000 },
  base: { file: "ggml-base.bin", url: `${HF_BASE}/ggml-base.bin`, minBytes: 100_000_000 },
} as const satisfies Record<string, WhisperModelSpec>;

export type WhisperModelName = keyof typeof WHISPER_MODELS;
export const DEFAULT_WHISPER_MODEL: WhisperModelName = "large-v3-turbo";

export function isWhisperModelName(value: unknown): value is WhisperModelName {
  // Own-property check — `in` would accept inherited keys like "toString",
  // which then crash the `WHISPER_MODELS[name]` lookups instead of falling
  // back to the default.
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(WHISPER_MODELS, value);
}

/** Resolve a possibly-unset / unknown model name to a valid one. */
export function resolveModelName(name: string | undefined): WhisperModelName {
  return isWhisperModelName(name) ? name : DEFAULT_WHISPER_MODEL;
}

export function modelFilePath(modelsDir: string, name: WhisperModelName): string {
  return path.join(modelsDir, WHISPER_MODELS[name].file);
}

/** A model is "ready" when its file exists and meets the size floor. */
export function isModelReady(modelsDir: string, name: WhisperModelName): boolean {
  try {
    return statSync(modelFilePath(modelsDir, name)).size >= WHISPER_MODELS[name].minBytes;
  } catch {
    return false;
  }
}

export type ModelDownloadState = "idle" | "downloading" | "ready" | "error";

export interface ModelStatus {
  state: ModelDownloadState;
  /** 0..1 — present only while downloading and Content-Length is known. */
  progress?: number;
  /** Present only in the "error" state. */
  error?: string;
}

/** Report status precedence: an in-flight download wins, then an on-disk ready
 *  file, then the last transient state (idle if none). Pure so the precedence
 *  is unit-testable without touching the filesystem. */
export function pickModelStatus(live: ModelStatus | undefined, isReady: boolean): ModelStatus {
  if (live?.state === "downloading") return live;
  if (isReady) return { state: "ready" };
  // A file that was ready and is gone (or in a folder no longer the configured one) is not ready any more.
  return live === undefined || live.state === "ready" ? { state: "idle" } : live;
}

/** Parse a `Content-Length` header to a byte count; unknown / malformed → 0. */
export function parseContentLength(header: string | null): number {
  return Number(header) || 0;
}

// Abort a download if no bytes arrive for this long (stalled connection).
const DOWNLOAD_STALL_TIMEOUT_MS = ONE_MINUTE_MS;

export interface ModelDownloader {
  getStatus: (name: WhisperModelName) => ModelStatus;
  ensure: (name: WhisperModelName) => Promise<void>;
}

interface StreamToFileDeps {
  downloadStatus: Map<WhisperModelName, ModelStatus>;
  onProgress: () => void;
}

/** Drain the response stream into a file of its own, resetting the stall timer on every chunk and publishing progress
 *  once the total size is known. Created exclusively, so neither a link nor another download is written through. */
async function streamToFile(
  body: ReadableStream<Uint8Array>,
  partialPath: string,
  total: number,
  name: WhisperModelName,
  deps: StreamToFileDeps,
): Promise<void> {
  const reader = body.getReader();
  const handle = await open(workspaceEntryPath(partialPath), "wx");
  let received = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      deps.onProgress();
      received += value.byteLength;
      await handle.writeFile(value);
      if (total > 0) deps.downloadStatus.set(name, { state: "downloading", progress: received / total });
    }
  } finally {
    await handle.close();
  }
}

const PARTIAL_SUFFIX = ".partial";
// Well past the stall timeout, after which a live download would have been aborted.
const ABANDONED_PARTIAL_MS = 5 * ONE_MINUTE_MS;

// The shape `randomUUID()` gives: version 4, RFC 4122 variant.
const UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

/** The names this downloader has given its partial files, and no other: the folder is the user's. */
export function isPartialOf(modelFile: string, name: string): boolean {
  const middle = name.startsWith(modelFile) && name.endsWith(PARTIAL_SUFFIX) ? name.slice(modelFile.length, -PARTIAL_SUFFIX.length) : null;
  return middle === "" || (middle !== null && new RegExp(`^\\.${UUID_PATTERN}$`).test(middle));
}

function isAbandoned(file: string): boolean {
  const info = lstatSync(file, { throwIfNoEntry: false });
  return info !== undefined && !info.isDirectory() && Date.now() - info.mtimeMs > ABANDONED_PARTIAL_MS;
}

/** Removes what this download wrote; a failure is logged rather than thrown over the download's own error. */
function removeOwnPartial(partial: string, logger: WhisperLogger): void {
  try {
    rmSync(partial, { force: true });
  } catch (err) {
    logger.warn("model download: a partial file could not be removed", { error: errorMessage(err) });
  }
}

/** A process that died mid-download leaves its large file behind, and nothing else would remove it. */
function removeAbandonedPartials(dest: string, logger: WhisperLogger): void {
  const dir = path.dirname(dest);
  try {
    readdirSync(dir)
      .filter((name) => isPartialOf(path.basename(dest), name))
      .map((name) => path.join(dir, name))
      .filter(isAbandoned)
      .forEach((file) => rmSync(file, { force: true }));
  } catch (err) {
    logger.warn("model download: an abandoned partial file could not be removed", { error: errorMessage(err) });
  }
}

/** Fetch a model into a `.partial` file of its own, reject a truncated transfer via the
 *  size floor, then atomically rename it into place. */
async function downloadModel(
  name: WhisperModelName,
  modelsDir: string,
  downloadStatus: Map<WhisperModelName, ModelStatus>,
  logger: WhisperLogger,
): Promise<void> {
  const spec = WHISPER_MODELS[name];
  mkdirSync(workspaceFolderPath(modelsDir), { recursive: true });
  const folderReal = realpathSyncOrNull(workspaceFolderPath(modelsDir));
  if (folderReal === null) throw new Error("the models folder could not be resolved");
  const dest = modelFilePath(folderReal, name);
  removeAbandonedPartials(dest, logger);
  const partial = `${dest}.${randomUUID()}${PARTIAL_SUFFIX}`;
  const controller = new AbortController();
  let stallTimer: ReturnType<typeof setTimeout> | null = null;
  const resetStall = () => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => controller.abort(), DOWNLOAD_STALL_TIMEOUT_MS);
  };
  try {
    const response = await fetch(spec.url, { signal: controller.signal });
    if (!response.ok || !response.body) {
      throw new Error(`download failed: HTTP ${response.status}`);
    }
    const total = parseContentLength(response.headers.get("content-length"));
    resetStall();
    await streamToFile(response.body, partial, total, name, { downloadStatus, onProgress: resetStall });
    assertSameFolder(modelsDir, folderReal);
    if (statSync(partial).size < spec.minBytes) {
      throw new Error("downloaded file is smaller than expected — likely truncated");
    }
    renameSync(partial, dest);
  } finally {
    if (stallTimer) clearTimeout(stallTimer);
    controller.abort(); // a failed write leaves the response running otherwise
    removeOwnPartial(partial, logger);
  }
}

/** The download is published only where the configured folder still leads. */
function assertSameFolder(modelsDir: string, folderReal: string): void {
  if (realpathSyncOrNull(workspaceFolderPath(modelsDir)) !== folderReal) throw new Error("the models folder changed during the download");
}

export function createModelDownloader(modelsDir: string, logger: WhisperLogger = NOOP_LOGGER): ModelDownloader {
  // A finished file on disk is the source of truth for "ready"; this map tracks
  // transient progress + the last error.
  const downloadStatus = new Map<WhisperModelName, ModelStatus>();

  function getStatus(name: WhisperModelName): ModelStatus {
    return pickModelStatus(downloadStatus.get(name), isModelReady(modelsDir, name));
  }

  // Fire-and-forget friendly: errors land in the status map, never thrown.
  // Idempotent — a second call while a download is in flight does nothing.
  async function ensure(name: WhisperModelName): Promise<void> {
    if (isModelReady(modelsDir, name)) {
      downloadStatus.set(name, { state: "ready" });
      return;
    }
    if (downloadStatus.get(name)?.state === "downloading") return;
    downloadStatus.set(name, { state: "downloading", progress: 0 });
    logger.info("model download: start", { model: name });
    try {
      await downloadModel(name, modelsDir, downloadStatus, logger);
      downloadStatus.set(name, { state: "ready" });
      logger.info("model download: ok", { model: name });
    } catch (err) {
      const error = errorMessage(err);
      downloadStatus.set(name, { state: "error", error });
      logger.error("model download: failed", { model: name, error });
    }
  }

  return { getStatus, ensure };
}
