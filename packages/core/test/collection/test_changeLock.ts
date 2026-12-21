import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import nodeFs, { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { collectionChangeCount, countedCollectionChange, withCollectionChange } from "../../src/collection/server/changeLock.ts";

const isCountFn = (value: unknown): value is typeof collectionChangeCount => typeof value === "function";
const isChangeFn = (value: unknown): value is typeof withCollectionChange => typeof value === "function";

const HOLD_MS = 50;

describe("collection change lock", () => {
  const place = { root: "", workspace: "", alias: "" };

  beforeEach(() => {
    place.root = mkdtempSync(path.join(tmpdir(), "change-lock-"));
    place.workspace = path.join(place.root, "workspace");
    place.alias = path.join(place.root, "alias");
    mkdirSync(place.workspace);
    symlinkSync(place.workspace, place.alias, "junction");
  });
  afterEach(() => rmSync(place.root, { recursive: true, force: true }));

  it("refuses a change, rather than queue it apart, when the workspace cannot be resolved for want of file descriptors", async () => {
    const resolveNative = nodeFs.realpathSync.native;
    Reflect.set(nodeFs.realpathSync, "native", (...args: Parameters<typeof resolveNative>) => {
      if (args[0] === place.alias) throw Object.assign(new Error("too many open files"), { code: "EMFILE" });
      return resolveNative(...args);
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        withCollectionChange(place.alias, async () => "ran"),
        /too many open files/,
      );
    } finally {
      Reflect.set(nodeFs.realpathSync, "native", resolveNative);
      syncBuiltinESMExports();
    }
  });

  it("refuses a change, rather than queue it apart, when an existing workspace cannot be resolved at all", async () => {
    const resolve = nodeFs.realpathSync;
    const fails = (target: unknown): never => {
      if (target === place.alias) throw Object.assign(new Error("i/o error"), { code: "EIO" });
      throw new Error("not mocked");
    };
    const failing = Object.assign((...args: Parameters<typeof resolve>) => (args[0] === place.alias ? fails(args[0]) : resolve(...args)), {
      native: (...args: Parameters<typeof resolve.native>) => (args[0] === place.alias ? fails(args[0]) : resolve.native(...args)),
    });
    Reflect.set(nodeFs, "realpathSync", failing);
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        withCollectionChange(place.alias, async () => "ran"),
        /cannot be resolved/,
      );
    } finally {
      Reflect.set(nodeFs, "realpathSync", resolve);
      syncBuiltinESMExports();
    }
  });

  it("counts a change when it starts and when it ends", async () => {
    const before = collectionChangeCount(place.workspace);
    const during = await countedCollectionChange(place.workspace, async () => collectionChangeCount(place.workspace));
    assert.deepEqual([during - before, collectionChangeCount(place.workspace) - before], [1, 2]);
  });

  it("counts a change that fails", async () => {
    const before = collectionChangeCount(place.workspace);
    await assert.rejects(countedCollectionChange(place.workspace, () => Promise.reject(new Error("no room"))));
    assert.equal(collectionChangeCount(place.workspace) - before, 2);
  });

  it("is one workspace under another name", async () => {
    const before = collectionChangeCount(place.workspace);
    await countedCollectionChange(place.alias, async () => undefined);
    assert.equal(collectionChangeCount(place.workspace) - before, 2);
    const order: string[] = [];
    const releaseFirst = { run: (): void => undefined };
    const first = withCollectionChange(place.workspace, () => new Promise<void>((resolve) => (releaseFirst.run = resolve)).then(() => order.push("first")));
    const second = withCollectionChange(place.alias, async () => order.push("second"));
    await new Promise((resolve) => setImmediate(resolve));
    releaseFirst.run();
    await Promise.all([first, second]);
    assert.deepEqual(order, ["first", "second"]);
  });

  it("is one lock and one count for every copy of the module, as when ESM and CommonJS are both loaded", async () => {
    // A query string loads the module a second time, as a separate copy.
    const secondCopy = new URL("../../src/collection/server/changeLock.ts?second-copy", import.meta.url).href;
    const second: unknown = await import(secondCopy);
    const exported = (name: string): unknown => (second !== null && typeof second === "object" ? Reflect.get(second, name) : null);
    const otherCount = exported("collectionChangeCount");
    const otherChange = exported("withCollectionChange");
    if (!isCountFn(otherCount) || !isChangeFn(otherChange)) throw new Error("the second copy lacks its exports");
    assert.notEqual(otherCount, collectionChangeCount);
    const before = otherCount(place.workspace);
    await countedCollectionChange(place.workspace, async () => undefined);
    assert.equal(otherCount(place.workspace) - before, 2);
    const order: string[] = [];
    const first = withCollectionChange(place.workspace, async () => {
      await new Promise((resolve) => setTimeout(resolve, HOLD_MS));
      order.push("first");
    });
    const later = otherChange(place.workspace, async () => order.push("second"));
    await Promise.all([first, later]);
    assert.deepEqual(order, ["first", "second"]);
  });
});
