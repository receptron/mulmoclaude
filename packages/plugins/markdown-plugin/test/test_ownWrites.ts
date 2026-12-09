import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createOwnWrites, MAX_REMEMBERED_WRITES } from "../src/plugins/markdown/ownWrites.ts";

describe("createOwnWrites", () => {
  it("claims a text it recorded", () => {
    const own = createOwnWrites();
    own.record("ours");
    assert.equal(own.claim("ours"), true);
  });

  it("does not claim a text nobody recorded", () => {
    const own = createOwnWrites();
    own.record("ours");
    assert.equal(own.claim("the agent's"), false);
  });

  it("claims nothing when empty, including the empty text", () => {
    const own = createOwnWrites();
    assert.equal(own.claim(""), false);
    assert.equal(own.claim("anything"), false);
  });

  it("claims an emptied document it wrote", () => {
    const own = createOwnWrites();
    own.record("");
    assert.equal(own.claim(""), true);
  });

  it("keeps claiming the same write, for an event delivered twice", () => {
    const own = createOwnWrites();
    own.record("ours");
    assert.equal(own.claim("ours"), true);
    assert.equal(own.claim("ours"), true);
  });

  it("claims the newest write when an older write's event was lost", () => {
    const own = createOwnWrites();
    own.record("first");
    own.record("second");
    assert.equal(own.claim("second"), true);
  });

  it("forgets writes older than the one the file was seen at", () => {
    const own = createOwnWrites();
    own.record("first");
    own.record("second");
    assert.equal(own.claim("second"), true);
    // The agent writing the text of our first save back is not ours any more.
    assert.equal(own.claim("first"), false);
  });

  it("keeps writes newer than the one claimed", () => {
    const own = createOwnWrites();
    own.record("first");
    own.record("second");
    assert.equal(own.claim("first"), true);
    assert.equal(own.claim("second"), true);
  });

  it("matches the newest copy when one text was written twice", () => {
    const own = createOwnWrites();
    own.record("same");
    own.record("other");
    own.record("same");
    assert.equal(own.claim("same"), true);
    assert.equal(own.claim("other"), false);
  });

  it("forgets a failed write", () => {
    const own = createOwnWrites();
    const forget = own.record("failed");
    forget();
    assert.equal(own.claim("failed"), false);
  });

  it("forgets only the failed write, not another with the same text", () => {
    const own = createOwnWrites();
    own.record("same");
    const forget = own.record("same");
    forget();
    assert.equal(own.claim("same"), true);
  });

  it("tolerates forgetting twice or after the write was dropped", () => {
    const own = createOwnWrites();
    const forget = own.record("first");
    own.record("second");
    own.claim("second");
    forget();
    forget();
    assert.equal(own.claim("second"), true);
  });

  it("ignores line-ending differences between the buffer and the file", () => {
    const own = createOwnWrites();
    own.record("a\nb\n");
    assert.equal(own.claim("a\r\nb\r\n"), true);
  });

  it("forgets everything on clear", () => {
    const own = createOwnWrites();
    own.record("ours");
    own.clear();
    assert.equal(own.claim("ours"), false);
  });

  it("remembers only the newest writes once the cap is reached", () => {
    const own = createOwnWrites();
    const texts = Array.from({ length: MAX_REMEMBERED_WRITES + 1 }, (_, index) => `write ${index}`);
    texts.forEach((text) => own.record(text));
    assert.equal(own.claim(texts[0] ?? ""), false);
    assert.equal(own.claim(texts[1] ?? ""), true);
  });
});
