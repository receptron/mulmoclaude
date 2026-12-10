import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createOwnWrites, MAX_REMEMBERED_WRITES, type OwnWrites } from "../src/plugins/markdown/ownWrites.ts";

/** Record and settle: a write whose response has come back. */
const landed = (own: OwnWrites, text: string): void => own.record(text).settle();

describe("createOwnWrites", () => {
  it("claims a text it recorded, settled or still on its way", () => {
    const own = createOwnWrites();
    landed(own, "settled");
    own.record("pending");
    assert.equal(own.claim("settled"), true);
    assert.equal(own.claim("pending"), true);
  });

  it("does not claim a text nobody recorded", () => {
    const own = createOwnWrites();
    landed(own, "ours");
    assert.equal(own.claim("the agent's"), false);
  });

  it("claims nothing when empty, including the empty text", () => {
    const own = createOwnWrites();
    assert.equal(own.claim(""), false);
    assert.equal(own.claim("anything"), false);
  });

  it("claims an emptied document it wrote", () => {
    const own = createOwnWrites();
    landed(own, "");
    assert.equal(own.claim(""), true);
  });

  it("keeps claiming the same write, for an event delivered twice", () => {
    const own = createOwnWrites();
    landed(own, "ours");
    assert.equal(own.claim("ours"), true);
    assert.equal(own.claim("ours"), true);
  });

  it("claims the newest write when an older write's event was lost", () => {
    const own = createOwnWrites();
    landed(own, "first");
    landed(own, "second");
    assert.equal(own.claim("second"), true);
  });

  it("forgets settled writes older than the one the file was seen at", () => {
    const own = createOwnWrites();
    landed(own, "first");
    landed(own, "second");
    assert.equal(own.claim("second"), true);
    // The agent writing the text of our first save back is not ours any more.
    assert.equal(own.claim("first"), false);
  });

  it("keeps an older write that has not settled: it can still land last", () => {
    const own = createOwnWrites();
    const older = own.record("checkbox");
    landed(own, "auto save");
    assert.equal(own.claim("auto save"), true);
    assert.equal(own.claim("checkbox"), true);
    older.settle();
    assert.equal(own.claim("checkbox"), true);
  });

  it("drops the older write once it has settled and the file moved past it", () => {
    const own = createOwnWrites();
    const older = own.record("older");
    landed(own, "newer");
    older.settle();
    assert.equal(own.claim("newer"), true);
    assert.equal(own.claim("older"), false);
  });

  it("keeps writes newer than the one claimed", () => {
    const own = createOwnWrites();
    landed(own, "first");
    landed(own, "second");
    assert.equal(own.claim("first"), true);
    assert.equal(own.claim("second"), true);
  });

  it("matches the newest copy when one text was written twice", () => {
    const own = createOwnWrites();
    landed(own, "same");
    landed(own, "other");
    landed(own, "same");
    assert.equal(own.claim("same"), true);
    assert.equal(own.claim("other"), false);
  });

  it("forgets a failed write", () => {
    const own = createOwnWrites();
    own.record("failed").forget();
    assert.equal(own.claim("failed"), false);
  });

  it("forgets only the failed write, not another with the same text", () => {
    const own = createOwnWrites();
    landed(own, "same");
    own.record("same").forget();
    assert.equal(own.claim("same"), true);
  });

  it("tolerates forgetting twice or after the write was dropped", () => {
    const own = createOwnWrites();
    const first = own.record("first");
    first.settle();
    landed(own, "second");
    own.claim("second");
    first.forget();
    first.forget();
    assert.equal(own.claim("second"), true);
  });

  it("ignores line-ending differences between the buffer and the file", () => {
    const own = createOwnWrites();
    landed(own, "a\nb\n");
    assert.equal(own.claim("a\r\nb\r\n"), true);
  });

  it("forgets everything on clear, pending writes included", () => {
    const own = createOwnWrites();
    landed(own, "settled");
    own.record("pending");
    own.clear();
    assert.equal(own.claim("settled"), false);
    assert.equal(own.claim("pending"), false);
  });

  it("remembers only the newest writes once the cap is reached", () => {
    const own = createOwnWrites();
    const texts = Array.from({ length: MAX_REMEMBERED_WRITES + 1 }, (_, index) => `write ${index}`);
    texts.forEach((text) => landed(own, text));
    assert.equal(own.claim(texts[0] ?? ""), false);
    assert.equal(own.claim(texts[1] ?? ""), true);
  });
});
