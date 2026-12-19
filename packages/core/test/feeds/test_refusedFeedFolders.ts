// A feed whose records or state folder is refused: the refresh says so, and nothing is recorded or started as if it had worked.
import { resetNotifierForTest, setTestWorker } from "./_setup.ts";
import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import { registerRetriever } from "../../src/feeds/server/retrievers/index.ts";
import { refreshOne } from "../../src/feeds/server/engine.ts";
import { readFeedState, updateFeedState, writeFeedState } from "../../src/feeds/server/state.ts";
import type { IngestSpec } from "../../src/feeds/ingestTypes.ts";
import type { LoadedCollection } from "../../src/collection/server/index.ts";
import { makeTempDir } from "../helpers/tempDir.js";

const DAY_ONE = "2026-01-01";
const DAY_TWO = "2026-01-02";
const place = { root: "" };
const fetched = { count: 0 };
registerRetriever("test-refused", async () => {
  fetched.count += 1;
  return {
    items: [
      { id: "a", date: DAY_ONE },
      { id: "b", date: DAY_TWO },
    ],
    cursor: { mark: "new" },
  };
});

const DECLARATIVE: unknown = { kind: "test-refused", url: "https://example.com", schedule: "hourly", map: { id: "id", date: "date" }, maxItems: 1 };
const AGENT: unknown = { kind: "agent", schedule: "daily", role: "general", template: "templates/refresh.md" };
const isIngest = (value: unknown): value is IngestSpec => typeof value === "object" && value !== null && "kind" in value;

function feedWith(ingest: unknown): LoadedCollection {
  assert.ok(isIngest(ingest));
  return {
    slug: "news",
    source: "feed",
    schema: {
      title: "News",
      icon: "rss_feed",
      dataPath: "data/news",
      primaryKey: "id",
      fields: { id: { type: "string", label: "ID", primary: true }, date: { type: "date", label: "Date" } },
      ingest,
    },
    dataDir: path.join(place.root, "data", "news"),
    skillDir: path.join(place.root, ".claude", "skills", "news"),
  };
}

const linkToNothing = (link: string): void => {
  mkdirSync(path.dirname(link), { recursive: true });
  symlinkSync(path.join(place.root, "nowhere"), link, "junction");
};
const refused = { name: "WorkspaceEscapeError" };

describe("a feed folder that is refused", () => {
  beforeEach(() => {
    resetNotifierForTest();
    fetched.count = 0;
    place.root = realpathSync.native(makeTempDir("feeds-refused-"));
    configureWorkspaceBoundary({ root: place.root, enforced: () => true });
  });
  afterEach(() => configureWorkspaceBoundary(null));

  it("reports a refused records folder and keeps the cursor, then catches up once it is repaired", async () => {
    const feed = feedWith(DECLARATIVE);
    await writeFeedState(place.root, feed, { slug: "news", lastFetchedAt: DAY_ONE, cursor: { mark: "old" }, consecutiveFailures: 0 });
    linkToNothing(feed.dataDir);
    const result = await refreshOne(place.root, feed);
    assert.equal(result.errors.length, 1);
    assert.deepEqual(await readFeedState(place.root, feed), { slug: "news", lastFetchedAt: DAY_ONE, cursor: { mark: "old" }, consecutiveFailures: 1 });
    rmSync(feed.dataDir);
    assert.deepEqual(await refreshOne(place.root, feed), { slug: "news", written: 2, removed: 1, errors: [] });
    assert.deepEqual((await readFeedState(place.root, feed)).cursor, { mark: "new" });
  });

  it("fetches and writes nothing when the state folder is refused", async () => {
    const feed = feedWith(DECLARATIVE);
    linkToNothing(path.join(place.root, "feeds", "news"));
    await assert.rejects(refreshOne(place.root, feed), refused);
    assert.equal(fetched.count, 0);
    assert.equal(existsSync(feed.dataDir), false);
  });

  it("launches no worker when the state folder is refused", async () => {
    const feed = feedWith(AGENT);
    mkdirSync(path.join(feed.skillDir, "templates"), { recursive: true });
    writeFileSync(path.join(feed.skillDir, "templates", "refresh.md"), "Refresh.");
    const launches: string[] = [];
    setTestWorker(async ({ roleId }) => {
      launches.push(roleId);
      return { ok: true, chatId: "chat" };
    });
    linkToNothing(path.join(place.root, "feeds", "news"));
    await assert.rejects(refreshOne(place.root, feed), refused);
    assert.deepEqual(launches, []);
  });

  it("does not run an update whose result could not be saved", async () => {
    const feed = feedWith(AGENT);
    const ran: string[] = [];
    linkToNothing(path.join(place.root, "feeds", "news"));
    const update = updateFeedState(place.root, feed, (state) => {
      ran.push(state.slug);
      return state;
    });
    await assert.rejects(update, refused);
    assert.deepEqual(ran, []);
  });
});
