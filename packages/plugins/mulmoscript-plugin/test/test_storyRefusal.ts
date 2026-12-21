import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import type { FileOps } from "gui-chat-protocol";
import { buildContext, createMulmoScriptServerOps } from "../src/server/ops";
import type { StoryPlaces } from "../src/server/types";

const stubFileOps: FileOps = {
  read: async () => "",
  readBytes: async () => new Uint8Array(),
  write: async () => {},
  readDir: async () => [],
  stat: async () => ({ mtimeMs: 0, size: 0 }),
  exists: async () => false,
  unlink: async () => {},
};

const root = realpathSync(mkdtempSync(path.join(tmpdir(), "mulmo-refusal-")));
after(() => rmSync(root, { recursive: true, force: true }));
const storiesDir = path.join(root, "stories");
mkdirSync(storiesDir);
const script = {
  $mulmocast: { version: "1.1" },
  audioParams: { bgm: { kind: "path", path: "/elsewhere/bgm.mp3" } },
  beats: [{ text: "hi", image: { type: "image", source: { kind: "path", path: "../pictures/a.png" } } }],
};
writeFileSync(path.join(storiesDir, "deck.json"), JSON.stringify(script));
const scriptPath = path.join(storiesDir, "deck.json");

function opsAnswering(answer: string | null, seen: StoryPlaces[]) {
  return createMulmoScriptServerOps({
    storiesDir,
    artifacts: stubFileOps,
    writeFileAtomic: async () => {},
    refusesStory: (places) => {
      seen.push(places);
      return answer;
    },
  });
}

describe("refusesStory", () => {
  it("is asked with the output folders and every referenced file, resolved from the script's folder", async () => {
    const seen: StoryPlaces[] = [];
    await opsAnswering("refused", seen).runMovieGeneration(scriptPath, () => {});
    assert.equal(seen.length, 1);
    const places = seen[0];
    assert.ok(places);
    const expected = ["/elsewhere/bgm.mp3", path.join(root, "pictures", "a.png"), path.join(storiesDir, "mulmo.config.json")];
    assert.deepEqual(places.references.sort(), expected.sort());
    const outDir = path.join(storiesDir, "output", "deck");
    assert.equal(places.folders[0], outDir);
    places.folders.forEach((folder) => assert.ok(folder.startsWith(outDir), folder));
  });

  it("stops a movie, a PDF and a single-script op before mulmocast runs, with its reason", async () => {
    const ops = opsAnswering("no, because", []);
    assert.deepEqual(await ops.runMovieGeneration(scriptPath, () => {}), { ok: false, error: "no, because" });
    const context = await buildContext(scriptPath);
    assert.ok(context);
    assert.deepEqual(await ops.runPdfGeneration(context, () => {}), { ok: false, error: "no, because" });
    const handled: string[] = [];
    const result = await ops.runStoryOp("stories/deck.json", {}, async () => {
      handled.push("ran");
      return { ok: true };
    });
    assert.deepEqual(result, { ok: false, code: "bad_request", error: "no, because" });
    assert.deepEqual(handled, []);
  });

  it("lets the op run when it answers null", async () => {
    const ops = opsAnswering(null, []);
    const result = await ops.runStoryOp("stories/deck.json", {}, async () => ({ ok: true, value: 1 }));
    assert.deepEqual(result, { ok: true, value: 1 });
  });
});

describe("confinesRenders", () => {
  async function strictNetworkSeen(confinesRenders?: () => boolean): Promise<boolean | undefined> {
    const ops = createMulmoScriptServerOps({
      storiesDir,
      artifacts: stubFileOps,
      writeFileAtomic: async () => {},
      ...(confinesRenders ? { confinesRenders } : {}),
    });
    const result = await ops.runStoryOp("stories/deck.json", {}, async ({ context }) => ({ ok: true, value: context.strictNetwork }));
    assert.ok(result.ok);
    return result.value;
  }

  it("hands the op a context in strict network mode when it answers true", async () => {
    assert.equal(await strictNetworkSeen(() => true), true);
  });

  it("leaves the context as built when it answers false or is absent", async () => {
    assert.notEqual(await strictNetworkSeen(() => false), true);
    assert.notEqual(await strictNetworkSeen(), true);
  });
});
