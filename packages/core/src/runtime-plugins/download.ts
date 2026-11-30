// Downloading a runtime plugin's metadata and package file. The deadline covers the whole transfer —
// headers AND body — because a server that sends headers and then stalls would otherwise hold the
// install forever, and the size cap is enforced while reading, so a lying Content-Length cannot
// make the host buffer more than it agreed to.
import { createHash } from "node:crypto";

export type FetchFn = typeof fetch;

export interface DownloadLimits {
  timeoutMs: number;
  maxBytes: number;
}

export class DownloadError extends Error {}

// A pending read is ended when the deadline passes: cancelling the reader settles it at once (the
// streams spec closes the reader whatever the source's own cancel does), and the abort reason is thrown.
// Never awaited, so a body whose cancel never settles cannot hold the install.
async function readCapped(body: ReadableStream<Uint8Array>, url: string, maxBytes: number, signal: AbortSignal): Promise<Buffer> {
  const reader = body.getReader();
  const onAbort = (): void => {
    reader.cancel(signal.reason).catch(() => undefined);
  };
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    return await collectChunks(reader, url, maxBytes, signal);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

async function collectChunks(reader: ReadableStreamDefaultReader<Uint8Array>, url: string, maxBytes: number, signal: AbortSignal): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (signal.aborted) throw signal.reason;
    if (done) return Buffer.concat(chunks);
    received += value.byteLength;
    if (received > maxBytes) {
      reader.cancel().catch(() => undefined);
      throw new DownloadError(`${url} is larger than ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
}

/** The response's body once it is known to be a success within the cap. */
// A refused response's body is cancelled, so the connection behind it is released rather than left
// streaming whatever the server keeps sending.
function refuseResponse(res: Response, message: string): never {
  res.body?.cancel().catch(() => undefined);
  throw new DownloadError(message);
}

function acceptedBody(res: Response, url: string, maxBytes: number): ReadableStream<Uint8Array> {
  if (!res.ok) refuseResponse(res, `${url} answered HTTP ${res.status}`);
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) refuseResponse(res, `${url} is ${declared} bytes, more than ${maxBytes}`);
  if (!res.body) throw new DownloadError(`${url} answered with no body`);
  return res.body;
}

// A fetch implementation is meant to reject once its signal aborts, but one that does not would hold
// the install forever; the request is raced against the signal so the deadline holds either way.
function settlesByDeadline<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason);
    if (signal.aborted) onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

export async function downloadBytes(fetchFn: FetchFn, url: string, headers: Record<string, string>, limits: DownloadLimits): Promise<Buffer> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DownloadError(`${url} did not finish within ${limits.timeoutMs}ms`)), limits.timeoutMs);
  try {
    const res = await settlesByDeadline(fetchFn(url, { headers, signal: controller.signal, redirect: "follow" }), controller.signal);
    return await readCapped(acceptedBody(res, url, limits.maxBytes), url, limits.maxBytes, controller.signal);
  } catch (err) {
    if (err instanceof DownloadError) throw err;
    const reason: unknown = controller.signal.aborted ? controller.signal.reason : err;
    throw reason instanceof DownloadError ? reason : new DownloadError(`${url} could not be downloaded: ${String(reason)}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadJson(fetchFn: FetchFn, url: string, headers: Record<string, string>, limits: DownloadLimits): Promise<unknown> {
  const bytes = await downloadBytes(fetchFn, url, headers, limits);
  try {
    return JSON.parse(bytes.toString("utf-8"));
  } catch {
    throw new DownloadError(`${url} did not answer with JSON`);
  }
}

// sha1 is not accepted: it is too weak to stand for "these are the bytes the registry published",
// and every version published since 2017 carries a sha512.
const SRI = /^(sha512|sha384|sha256)-([A-Za-z0-9+/=]+)$/;

/** Whether `bytes` match an npm `dist.integrity` (Subresource Integrity, possibly several space-
 *  separated hashes) — the strongest algorithm present must match. False when none is recognised. */
export function matchesIntegrity(bytes: Uint8Array, integrity: string): boolean {
  const hashes = integrity
    .split(/\s+/)
    .map((part) => SRI.exec(part))
    .filter((match): match is RegExpExecArray => match !== null);
  const order = ["sha512", "sha384", "sha256"];
  const strongest = order.find((algorithm) => hashes.some((match) => match[1] === algorithm));
  if (strongest === undefined) return false;
  const actual = createHash(strongest).update(bytes).digest("base64");
  return hashes.some((match) => match[1] === strongest && match[2] === actual);
}
