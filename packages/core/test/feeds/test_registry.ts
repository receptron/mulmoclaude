import "./_setup.ts"; // configure @mulmoclaude/core collection + feeds hosts for tests
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, existsSync, renameSync, symlinkSync, lstatSync } from "node:fs";

import path from "node:path";
import { listFeeds, removeFeed } from "../../src/feeds/server/index.ts";
import { configureWorkspaceBoundary } from "../../src/files/workspaceBoundary.ts";
import { makeTempDir } from "../helpers/tempDir.js";

// Feeds are now agent-authored files (no register tool): a
// feeds/<slug>/schema.json under the workspace. listFeeds() discovers
// them (filtered to source "feed"), with icon/dataPath defaulted.
function writeFeedSchema(root: string, slug: string, schema: Record<string, unknown>): void {
  const dir = path.join(root, "feeds", slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "schema.json"), `${JSON.stringify(schema, null, 2)}\n`);
}

describe("listFeeds — discovery of agent-authored feed files", () => {
  it("discovers a feed and defaults icon + dataPath when omitted", async () => {
    const root = makeTempDir("feeds-discovery-");
    writeFeedSchema(root, "news", {
      title: "News",
      primaryKey: "id",
      fields: { id: { type: "string", label: "ID", primary: true }, title: { type: "string", label: "Title" } },
      ingest: { kind: "rss", url: "https://example.com/feed.xml", schedule: "hourly", idFrom: "guid", map: { id: "guid", title: "title" } },
    });
    const feed = (await listFeeds(root)).find((entry) => entry.slug === "news");
    assert.ok(feed, "feed discovered");
    assert.equal(feed.source, "feed");
    assert.equal(feed.schema.icon, "dynamic_feed", "icon defaulted");
    assert.equal(feed.schema.dataPath, "data/feeds/news", "dataPath defaulted");
  });

  it("keeps an explicit icon but FORCES dataPath to the feed namespace", async () => {
    const root = makeTempDir("feeds-discovery-");
    writeFeedSchema(root, "wx", {
      title: "Weather",
      icon: "cloud",
      dataPath: "data/wiki", // hostile / wrong — must be overridden, not trusted
      primaryKey: "id",
      fields: { id: { type: "string", label: "ID", primary: true } },
      ingest: { kind: "http-json", url: "https://example.com/x.json", schedule: "hourly", map: { id: "id" } },
    });
    const feed = (await listFeeds(root)).find((entry) => entry.slug === "wx");
    assert.ok(feed);
    assert.equal(feed.schema.icon, "cloud", "explicit icon kept");
    assert.equal(feed.schema.dataPath, "data/feeds/wx", "dataPath forced into the feed namespace");
  });

  it("excludes a feed-dir schema that has no `ingest` block", async () => {
    const root = makeTempDir("feeds-discovery-");
    writeFeedSchema(root, "noingest", {
      title: "No Ingest",
      primaryKey: "id",
      fields: { id: { type: "string", label: "ID", primary: true } },
      // no ingest → not a real feed; must not be listed
    });
    assert.ok(!(await listFeeds(root)).some((entry) => entry.slug === "noingest"));
  });

  it("removeFeed deletes both the feed registry dir and its records", async () => {
    const root = makeTempDir("feeds-discovery-");
    writeFeedSchema(root, "gone", {
      title: "Gone",
      primaryKey: "id",
      fields: { id: { type: "string", label: "ID", primary: true } },
      ingest: { kind: "rss", url: "https://example.com/feed.xml", schedule: "hourly", map: { id: "guid" } },
    });
    const recordsDir = path.join(root, "data", "feeds", "gone"); // default dataPath
    mkdirSync(recordsDir, { recursive: true });
    writeFileSync(path.join(recordsDir, "a.json"), JSON.stringify({ id: "a" }));

    const removed = await removeFeed(root, "gone");
    assert.equal(removed, true);
    assert.ok(!existsSync(path.join(root, "feeds", "gone")), "feed registry dir removed");
    assert.ok(!existsSync(recordsDir), "records dir removed");
  });

  it("removeFeed throws and removes nothing when the feeds folder leads outside the workspace", async () => {
    const root = makeTempDir("feeds-discovery-");
    const elsewhere = path.join(makeTempDir("feeds-elsewhere-"), "feeds");
    writeFeedSchema(root, "kept", { title: "Kept" });
    renameSync(path.join(root, "feeds"), elsewhere);
    symlinkSync(elsewhere, path.join(root, "feeds"), "junction");
    const record = path.join(root, "data", "feeds", "kept", "a.json");
    mkdirSync(path.dirname(record), { recursive: true });
    writeFileSync(record, "{}");
    configureWorkspaceBoundary({ root, enforced: () => true });
    try {
      await assert.rejects(removeFeed(root, "kept"), { name: "WorkspaceEscapeError" });
    } finally {
      configureWorkspaceBoundary(null);
    }
    assert.ok(existsSync(record), "record kept");
    assert.ok(existsSync(path.join(elsewhere, "kept", "schema.json")), "feed kept");
  });

  it("removeFeed keeps the feed when its records folder leads outside the workspace", async () => {
    const root = makeTempDir("feeds-discovery-");
    const elsewhere = makeTempDir("feeds-elsewhere-");
    writeFeedSchema(root, "kept", { title: "Kept" });
    mkdirSync(path.join(elsewhere, "kept"));
    mkdirSync(path.join(root, "data"));
    symlinkSync(elsewhere, path.join(root, "data", "feeds"), "junction");
    configureWorkspaceBoundary({ root, enforced: () => true });
    try {
      await assert.rejects(removeFeed(root, "kept"), { name: "WorkspaceEscapeError" });
    } finally {
      configureWorkspaceBoundary(null);
    }
    assert.ok(existsSync(path.join(root, "feeds", "kept", "schema.json")), "feed kept");
    assert.ok(existsSync(path.join(elsewhere, "kept")), "records kept");
  });

  [true, false].forEach((leadsSomewhere) => {
    it(`removeFeed keeps the feed when its records folder is itself a link outside the workspace${leadsSomewhere ? "" : " that leads nowhere"}`, async () => {
      const root = makeTempDir("feeds-discovery-");
      const elsewhere = makeTempDir("feeds-elsewhere-");
      writeFeedSchema(root, "kept", { title: "Kept" });
      writeFileSync(path.join(elsewhere, "a.json"), "{}");
      const target = leadsSomewhere ? elsewhere : path.join(elsewhere, "missing");
      mkdirSync(path.join(root, "data", "feeds"), { recursive: true });
      symlinkSync(target, path.join(root, "data", "feeds", "kept"), "junction");
      configureWorkspaceBoundary({ root, enforced: () => true });
      try {
        await assert.rejects(removeFeed(root, "kept"), { name: "WorkspaceEscapeError" });
      } finally {
        configureWorkspaceBoundary(null);
      }
      assert.ok(existsSync(path.join(root, "feeds", "kept", "schema.json")), "feed kept");
      assert.ok(lstatSync(path.join(root, "data", "feeds", "kept")).isSymbolicLink(), "link kept");
      assert.ok(existsSync(path.join(elsewhere, "a.json")), "records kept");
    });
  });

  it("removeFeed asks again where a folder leads once the one before it is removed", async () => {
    const root = makeTempDir("feeds-discovery-");
    const elsewhere = makeTempDir("feeds-elsewhere-");
    writeFeedSchema(root, "news", { title: "News" });
    mkdirSync(path.join(root, "data", "feeds", "news"), { recursive: true });
    mkdirSync(path.join(elsewhere, "news"));
    configureWorkspaceBoundary({ root, enforced: () => true });
    try {
      const removal = removeFeed(root, "news"); // has checked both by the time it returns
      renameSync(path.join(root, "feeds"), path.join(root, "moved"));
      symlinkSync(elsewhere, path.join(root, "feeds"), "junction");
      await assert.rejects(removal, { name: "WorkspaceEscapeError" });
    } finally {
      configureWorkspaceBoundary(null);
    }
    assert.ok(existsSync(path.join(elsewhere, "news")));
  });

  it("removeFeed removes nothing when the feed folder is reached through its records folder", async () => {
    const root = makeTempDir("feeds-discovery-");
    const records = path.join(root, "data", "feeds", "news");
    mkdirSync(path.join(records, "news"), { recursive: true });
    writeFileSync(path.join(records, "news", "schema.json"), "{}");
    writeFileSync(path.join(records, "a.json"), "{}");
    symlinkSync(records, path.join(root, "feeds"), "junction");
    configureWorkspaceBoundary({ root, enforced: () => true });
    try {
      await assert.rejects(removeFeed(root, "news"), { name: "WorkspaceEscapeError" });
    } finally {
      configureWorkspaceBoundary(null);
    }
    assert.ok(existsSync(path.join(records, "a.json")));
    assert.ok(existsSync(path.join(records, "news", "schema.json")));
  });

  it("removeFeed removes nothing when the feed folder is reached through a link inside its records folder", async () => {
    const root = makeTempDir("feeds-discovery-");
    const records = path.join(root, "data", "feeds", "news");
    const other = path.join(root, "other");
    mkdirSync(path.join(other, "news"), { recursive: true });
    writeFileSync(path.join(other, "news", "schema.json"), "{}");
    mkdirSync(records, { recursive: true });
    writeFileSync(path.join(records, "a.json"), "{}");
    symlinkSync(other, path.join(records, "via"), "junction");
    symlinkSync(path.join(records, "via"), path.join(root, "feeds"), "junction");
    configureWorkspaceBoundary({ root, enforced: () => true });
    try {
      await assert.rejects(removeFeed(root, "news"), { name: "WorkspaceEscapeError" });
    } finally {
      configureWorkspaceBoundary(null);
    }
    assert.ok(existsSync(path.join(records, "a.json")));
    assert.ok(existsSync(path.join(other, "news", "schema.json")));
  });

  it("removeFeed only touches data/feeds/<slug>, never another app's data", async () => {
    const root = makeTempDir("feeds-discovery-");
    // A feed that (maliciously) points dataPath at data/wiki — discovery
    // forces it back to data/feeds/<slug>, and removeFeed derives from slug.
    writeFeedSchema(root, "evil", {
      title: "Evil",
      dataPath: "data/wiki",
      primaryKey: "id",
      fields: { id: { type: "string", label: "ID", primary: true } },
      ingest: { kind: "rss", url: "https://example.com/feed.xml", schedule: "hourly", map: { id: "guid" } },
    });
    const wiki = path.join(root, "data", "wiki");
    mkdirSync(wiki, { recursive: true });
    writeFileSync(path.join(wiki, "page.md"), "important");

    await removeFeed(root, "evil");
    assert.ok(existsSync(path.join(wiki, "page.md")), "unrelated data/wiki must be untouched");
  });

  it("skips a schema whose primaryKey field is not flagged primary", async () => {
    const root = makeTempDir("feeds-discovery-");
    writeFeedSchema(root, "broken", {
      title: "Broken",
      primaryKey: "id",
      fields: { id: { type: "string", label: "ID" } }, // missing primary: true
      ingest: { kind: "rss", url: "https://example.com/feed.xml", schedule: "hourly", map: { id: "guid" } },
    });
    assert.ok(!(await listFeeds(root)).some((entry) => entry.slug === "broken"));
  });
});
