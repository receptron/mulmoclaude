import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { nearestPackageRoot } from "../../../server/utils/packageRoot.js";

const ROOT = path.parse(process.cwd()).root;
const underRoot = (...segments: string[]): string => path.join(ROOT, ...segments);
const hasOnly =
  (...dirs: string[]) =>
  (target: string): boolean =>
    dirs.some((dir) => path.join(dir, "package.json") === target);

describe("nearestPackageRoot", () => {
  it("is the start directory when it holds a package.json", () => {
    assert.equal(nearestPackageRoot(underRoot("pkg"), hasOnly(underRoot("pkg"), underRoot())), underRoot("pkg"));
  });

  it("is the nearest ancestor holding one, skipping the directories that do not", () => {
    assert.equal(nearestPackageRoot(underRoot("pkg", "dist", "server", "system"), hasOnly(underRoot("pkg"), underRoot())), underRoot("pkg"));
    assert.equal(nearestPackageRoot(underRoot("repo", "server", "system"), hasOnly(underRoot("repo"))), underRoot("repo"));
  });

  it("reaches the filesystem root and stops there", () => {
    assert.equal(nearestPackageRoot(underRoot("a", "b"), hasOnly(underRoot())), underRoot());
    assert.equal(
      nearestPackageRoot(underRoot("a", "b"), () => false),
      null,
    );
    assert.equal(
      nearestPackageRoot(underRoot(), () => false),
      null,
    );
  });
});
