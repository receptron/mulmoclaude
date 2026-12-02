// The background refresh of a stale sandbox image (#3728), driven through fake docker / npm.

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { SANDBOX_IMAGE_STALE_DAYS, type SandboxImageInfo } from "../../server/system/sandboxImageInfo.ts";
import { refreshSandboxImage, type SandboxRefreshDeps } from "../../server/system/sandboxRefresh.ts";

const SHA = "dockerfile-sha";
const staleImage: SandboxImageInfo = { dockerfileSha: SHA, claudeCodeVersion: "2.1.232", ageDays: SANDBOX_IMAGE_STALE_DAYS + 80 };

interface Fake {
  deps: SandboxRefreshDeps;
  builds: string[];
  removed: string[];
  logs: string[];
}

function fake(overrides: Partial<SandboxRefreshDeps> = {}, ids: string[] = ["old-id", "new-id"]): Fake {
  const builds: string[] = [];
  const removed: string[] = [];
  const logs: string[] = [];
  const idQueue = [...ids];
  const deps: SandboxRefreshDeps = {
    latestVersion: () => Promise.resolve("2.1.334"),
    inspect: () => Promise.resolve(staleImage),
    imageId: () => Promise.resolve(idQueue.length > 1 ? (idQueue.shift() ?? null) : (idQueue[0] ?? null)),
    build: (sha, version) => {
      builds.push(`${sha}@${version}`);
      return Promise.resolve();
    },
    remove: (imageId) => {
      removed.push(imageId);
      return Promise.resolve();
    },
    info: (message) => logs.push(`info ${message}`),
    warn: (message) => logs.push(`warn ${message}`),
    ...overrides,
  };
  return { deps, builds, removed, logs };
}

describe("refreshSandboxImage", () => {
  it("rebuilds a stale image with npm's version, then removes the image it replaced", async () => {
    const run = fake();
    assert.equal(await refreshSandboxImage(SHA, run.deps), "refreshed");
    assert.deepEqual(run.builds, [`${SHA}@2.1.334`]);
    assert.deepEqual(run.removed, ["old-id"]);
  });

  it("keeps the image when npm cannot be asked, it is not stale, or it is another installation's", async () => {
    const offline = fake({ latestVersion: () => Promise.resolve(null) });
    assert.equal(await refreshSandboxImage(SHA, offline.deps), "kept");
    const fresh = fake({ inspect: () => Promise.resolve({ ...staleImage, ageDays: 1 }) });
    assert.equal(await refreshSandboxImage(SHA, fresh.deps), "kept");
    const other = fake({ inspect: () => Promise.resolve({ ...staleImage, dockerfileSha: "someone-elses" }) });
    assert.equal(await refreshSandboxImage(SHA, other.deps), "kept");
    const none = fake({ inspect: () => Promise.resolve(null) });
    assert.equal(await refreshSandboxImage(SHA, none.deps), "kept");
    assert.deepEqual([...offline.builds, ...fresh.builds, ...other.builds, ...none.builds], []);
  });

  it("leaves the current image and does not throw when the build fails", async () => {
    const run = fake({ build: () => Promise.reject(new Error("docker build exited with code 1")) });
    assert.equal(await refreshSandboxImage(SHA, run.deps), "failed");
    assert.deepEqual(run.removed, []);
    assert.ok(run.logs.some((line) => line.startsWith("warn background refresh")));
  });

  it("keeps a replaced image a container still uses, without failing the refresh", async () => {
    const run = fake({ remove: () => Promise.reject(new Error("image is being used by running container")) });
    assert.equal(await refreshSandboxImage(SHA, run.deps), "refreshed");
    assert.ok(run.logs.some((line) => line.includes("still in use")));
  });

  it("removes nothing when the id did not change", async () => {
    const run = fake({}, ["same-id"]);
    assert.equal(await refreshSandboxImage(SHA, run.deps), "refreshed");
    assert.deepEqual(run.removed, []);
  });

  it("runs one refresh at a time in a process", async () => {
    const gate: { release?: () => void } = {};
    const held = new Promise<void>((resolve) => (gate.release = resolve));
    const slow = fake({ build: () => held });
    const first = refreshSandboxImage(SHA, slow.deps);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(await refreshSandboxImage(SHA, fake().deps), "busy");
    gate.release?.();
    assert.equal(await first, "refreshed");
  });
});
