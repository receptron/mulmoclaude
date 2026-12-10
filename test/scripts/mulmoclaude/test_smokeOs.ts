import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ALL_OSES, PR_BASE_OSES, parseChangedFiles, smokeOses, touchesLaunchPath } from "../../../scripts/mulmoclaude/smokeOs.mjs";

const LAUNCH_PATHS = [
  "scripts/mulmoclaude/tarball.mjs",
  "scripts/mulmoclaude/smokeOs.mjs",
  ".github/workflows/mulmoclaude_smoke.yaml",
  "packages/mulmoclaude/bin/mulmoclaude.js",
  "packages/mulmoclaude/bin/prepare-dist.js",
  "packages/mulmoclaude/server/index.ts",
  "packages/mulmoclaude/server/utils/port.mjs",
  "packages/mulmoclaude/server/utils/launch-env.mjs",
  "packages/mulmoclaude/server/utils/packageRoot.ts",
  "packages/mulmoclaude/server/utils/claudeBin.ts",
  "packages/mulmoclaude/server/utils/clientDir.ts",
  "packages/mulmoclaude/server/agent/config.ts",
  "packages/mulmoclaude/server/system/appVersion.ts",
];

const OTHER_PATHS = [
  "packages/mulmoclaude/src/App.vue",
  "packages/mulmoclaude/server/utils/time.ts",
  "packages/mulmoclaude/server/index.test.ts",
  "packages/mulmoclaude/server/api/index.ts",
  "packages/mulmoclaude/server/utils/files/wiki-io.ts",
  "packages/mulmoclaude/server/utils/launcher/icon.mjs",
  "packages/mulmoclaude/server/agent/config.test.ts",
  "packages/mulmoclaude/bin.js",
  "packages/mulmoclaude/package.json",
  "packages/core/package.json",
  "packages/plugins/markdown-plugin/src/index.ts",
  "yarn.lock",
  "package.json",
  ".github/workflows/pull_request.yaml",
  ".github/workflows/mulmoclaude_smoke.yaml.bak",
  "docs/scripts/mulmoclaude/x.md",
  "xscripts/mulmoclaude/tarball.mjs",
];

describe("touchesLaunchPath", () => {
  for (const file of LAUNCH_PATHS) {
    it(`matches ${file}`, () => assert.equal(touchesLaunchPath([file]), true));
  }
  for (const file of OTHER_PATHS) {
    it(`does not match ${file}`, () => assert.equal(touchesLaunchPath([file]), false));
  }
  it("is false for no files", () => assert.equal(touchesLaunchPath([]), false));
  it("is true when one launch path sits among others", () => {
    assert.equal(touchesLaunchPath([...OTHER_PATHS, ...LAUNCH_PATHS.slice(0, 1)]), true);
  });
  it("does not match a Windows-separated path (git always prints /)", () => {
    assert.equal(touchesLaunchPath(["scripts\\mulmoclaude\\tarball.mjs"]), false);
  });
});

describe("smokeOses", () => {
  it("runs every OS when a PR touches the launch path", () => {
    assert.deepEqual(smokeOses({ eventName: "pull_request", changedFiles: ["packages/mulmoclaude/bin/mulmoclaude.js"] }), ALL_OSES);
  });
  it("runs ubuntu only when a PR does not touch the launch path", () => {
    assert.deepEqual(smokeOses({ eventName: "pull_request", changedFiles: ["packages/mulmoclaude/src/App.vue"] }), PR_BASE_OSES);
  });
  it("runs ubuntu only for a PR with no changed files", () => {
    assert.deepEqual(smokeOses({ eventName: "pull_request", changedFiles: [] }), PR_BASE_OSES);
  });
  for (const eventName of ["push", "schedule", "workflow_dispatch", "unknown"]) {
    it(`runs every OS on ${eventName}, whatever changed`, () => {
      assert.deepEqual(smokeOses({ eventName, changedFiles: [] }), ALL_OSES);
    });
  }
  it("always includes ubuntu", () => {
    [...LAUNCH_PATHS, ...OTHER_PATHS].forEach((file) => {
      assert.ok(smokeOses({ eventName: "pull_request", changedFiles: [file] }).includes("ubuntu-latest"));
    });
  });
});

describe("parseChangedFiles", () => {
  it("splits LF and CRLF lines and drops blanks", () => {
    assert.deepEqual(parseChangedFiles("a.ts\r\nb.ts\n\n  c.ts  \n"), ["a.ts", "b.ts", "c.ts"]);
  });
  it("returns nothing for empty input", () => {
    assert.deepEqual(parseChangedFiles(""), []);
    assert.deepEqual(parseChangedFiles("\n\n"), []);
  });
});
