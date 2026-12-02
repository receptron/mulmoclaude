// Tests for `server/utils/workspace-path.mjs` — the workspace the launcher, the server it starts and
// `mulmoclaude plugin` all use.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { homedir } from "node:os";
import path from "node:path";

import { resolveAbsoluteWorkspacePath } from "../../server/utils/workspace-path.mjs";

describe("resolveAbsoluteWorkspacePath", () => {
  const launchDir = path.resolve("/launch/here");

  it("reads a relative value against the folder the launcher runs in", () => {
    assert.equal(resolveAbsoluteWorkspacePath({ processEnv: { MULMOCLAUDE_WORKSPACE_PATH: "ws" } }, launchDir), path.join(launchDir, "ws"));
    assert.equal(resolveAbsoluteWorkspacePath({ envFileValues: { MULMOCLAUDE_WORKSPACE_PATH: "../ws" } }, launchDir), path.resolve(launchDir, "../ws"));
  });

  it("keeps an absolute value and the default as they are", () => {
    const absolute = path.resolve("/data/ws");
    assert.equal(resolveAbsoluteWorkspacePath({ processEnv: { MULMOCLAUDE_WORKSPACE_PATH: absolute } }, launchDir), absolute);
    assert.equal(resolveAbsoluteWorkspacePath({ processEnv: {} }, launchDir), path.join(homedir(), "mulmoclaude"));
    assert.equal(resolveAbsoluteWorkspacePath({ processEnv: { MULMOCLAUDE_WORKSPACE_PATH: "" } }, launchDir), path.join(homedir(), "mulmoclaude"));
  });
});
