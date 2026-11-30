// Downloads stop at their deadline and their size cap, whatever the server says, and integrity is
// checked by the strongest hash the registry gives.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DownloadError, downloadBytes, matchesIntegrity, type FetchFn } from "../../src/runtime-plugins/download.ts";

const streamOf = (chunks: Uint8Array[], stallAfter = Infinity): ReadableStream<Uint8Array> => {
  let sent = 0;
  return new ReadableStream({
    pull(controller) {
      if (sent >= stallAfter) return new Promise(() => undefined);
      const chunk = chunks[sent++];
      if (chunk === undefined) controller.close();
      else controller.enqueue(chunk);
      return undefined;
    },
  });
};

// A fake fetch that honours the abort signal the way the real one does.
const fakeFetch =
  (respond: () => Response): FetchFn =>
  (_url, init) =>
    new Promise((resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      resolve(respond());
    });

const limits = { timeoutMs: 200, maxBytes: 10 };

describe("downloadBytes", () => {
  it("returns the whole body", async () => {
    const bytes = await downloadBytes(
      fakeFetch(() => new Response(streamOf([new Uint8Array([1, 2]), new Uint8Array([3])]))),
      "https://x/a",
      {},
      limits,
    );
    assert.deepEqual([...bytes], [1, 2, 3]);
  });

  it("refuses an error status, naming the URL", async () => {
    await assert.rejects(
      downloadBytes(
        fakeFetch(() => new Response("no", { status: 404 })),
        "https://x/missing",
        {},
        limits,
      ),
      (err: unknown) => err instanceof DownloadError && err.message.includes("https://x/missing") && err.message.includes("404"),
    );
  });

  it("refuses a declared size over the cap before reading", async () => {
    const res = () => new Response(streamOf([new Uint8Array(1)]), { headers: { "content-length": "11" } });
    await assert.rejects(downloadBytes(fakeFetch(res), "https://x/big", {}, limits), /more than 10/);
  });

  it("stops reading once the body passes the cap, whatever Content-Length claimed", async () => {
    const res = () => new Response(streamOf([new Uint8Array(6), new Uint8Array(6)]), { headers: { "content-length": "1" } });
    await assert.rejects(downloadBytes(fakeFetch(res), "https://x/liar", {}, limits), /larger than 10 bytes/);
  });

  it("gives up when the body stalls after the headers", async () => {
    const res = () => new Response(streamOf([new Uint8Array(1)], 1));
    await assert.rejects(
      downloadBytes(fakeFetch(res), "https://x/stall", {}, limits),
      (err: unknown) => err instanceof DownloadError && err.message.includes("did not finish within 200ms"),
    );
  });

  it("holds the deadline when the body's cancel never settles", { timeout: 5000 }, async () => {
    const neverCancels = (stall: boolean): ReadableStream<Uint8Array> =>
      new ReadableStream({
        pull(controller) {
          if (stall) return new Promise(() => undefined);
          controller.enqueue(new Uint8Array(11));
          return undefined;
        },
        cancel: () => new Promise(() => undefined),
      });
    await assert.rejects(
      downloadBytes(
        fakeFetch(() => new Response(neverCancels(false))),
        "https://x/cap",
        {},
        limits,
      ),
      /larger than 10 bytes/,
    );
    await assert.rejects(
      downloadBytes(
        fakeFetch(() => new Response(neverCancels(true))),
        "https://x/stuck",
        {},
        limits,
      ),
      (err: unknown) => err instanceof DownloadError && err.message.includes("did not finish within 200ms"),
    );
  });

  it("reports a network failure as a DownloadError naming the URL", async () => {
    const failing: FetchFn = () => Promise.reject(new Error("ECONNREFUSED"));
    await assert.rejects(
      downloadBytes(failing, "https://x/down", {}, limits),
      (err: unknown) => err instanceof DownloadError && err.message.includes("https://x/down"),
    );
  });
});

describe("matchesIntegrity / matchesShasum", () => {
  const bytes = new TextEncoder().encode("package bytes");
  const sri = (algorithm: string, data: Uint8Array) => `${algorithm}-${createHash(algorithm).update(data).digest("base64")}`;

  it("accepts the bytes the hash was made from, and refuses any other", () => {
    assert.equal(matchesIntegrity(bytes, sri("sha512", bytes)), true);
    assert.equal(matchesIntegrity(new TextEncoder().encode("other"), sri("sha512", bytes)), false);
  });

  it("judges by the strongest algorithm present, so a weak match cannot cover a strong mismatch", () => {
    const other = new TextEncoder().encode("other");
    assert.equal(matchesIntegrity(bytes, `${sri("sha256", bytes)} ${sri("sha512", other)}`), false);
    assert.equal(matchesIntegrity(bytes, `${sri("sha256", other)} ${sri("sha512", bytes)}`), true);
  });

  it("does not accept sha1, which is too weak to vouch for the bytes", () => {
    assert.equal(matchesIntegrity(bytes, sri("sha1", bytes)), false, "even a sha1 the bytes match is refused");
  });

  it("refuses an integrity it cannot read", () => {
    for (const integrity of ["", "md5-abc", "sha512", "not a hash"]) assert.equal(matchesIntegrity(bytes, integrity), false, integrity);
  });
});
