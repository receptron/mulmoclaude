import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pathReferences } from "../src/server/pathReferences";

describe("pathReferences", () => {
  it("collects every path source at any depth, in arrays and objects", () => {
    const script = {
      audioParams: { bgm: { kind: "path", path: "music/bgm.mp3" } },
      beats: [
        { image: { type: "image", source: { kind: "path", path: "/abs/a.png" } } },
        { image: { type: "movie", source: { kind: "url", url: "https://example.com/m.mp4" } } },
        { image: { type: "mermaid", code: { kind: "path", path: "diagrams/d.mmd" } }, references: [[{ kind: "path", path: "deep.txt" }]] },
      ],
    };
    assert.deepEqual(pathReferences(script).sort(), ["/abs/a.png", "deep.txt", "diagrams/d.mmd", "music/bgm.mp3"]);
  });

  it("finds nothing in a value with no path source", () => {
    [undefined, null, 0, "path", [], {}, { kind: "path" }, { kind: "path", path: 1 }, { kind: "url", path: "x" }, { kind: "PATH", path: "x" }].forEach(
      (value) => assert.deepEqual(pathReferences(value), [], JSON.stringify(value)),
    );
  });

  it("keeps a path source's own nested sources", () => {
    assert.deepEqual(pathReferences({ kind: "path", path: "outer", extra: { kind: "path", path: "inner" } }), ["outer", "inner"]);
  });
});
