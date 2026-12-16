// Tests for `server/utils/launch-env.mjs` — the launcher's `.env`
// loader that lets `npx mulmoclaude` users keep secrets in the launch
// dir instead of the isolated ~/mulmoclaude workspace. (#2081.)

import { describe, it } from "node:test";
import assert from "node:assert/strict";

import path from "node:path";

import {
  parseEnvFile,
  mergeLaunchEnv,
  describeLaunchEnvLoad,
  findContainingWorkspace,
  describeIgnoredLaunchEnv,
  planLaunchEnv,
} from "../../server/utils/launch-env.mjs";

describe("launch-env parseEnvFile", () => {
  it("returns exists:false for a missing file (never throws)", () => {
    const result = parseEnvFile("/no/such/dir/.env");
    assert.deepEqual(result, { exists: false, parsed: {} });
  });

  it("returns exists:false when readFileSync throws (e.g. EACCES)", () => {
    const result = parseEnvFile("/x/.env", {
      readFileSync: () => {
        throw new Error("EACCES");
      },
    });
    assert.equal(result.exists, false);
    assert.deepEqual(result.parsed, {});
  });

  it("parses an existing file's contents", () => {
    const result = parseEnvFile("/x/.env", {
      readFileSync: () => "GEMINI_API_KEY=abc\nFOO=bar\n",
    });
    assert.equal(result.exists, true);
    assert.deepEqual(result.parsed, { GEMINI_API_KEY: "abc", FOO: "bar" });
  });

  it("honours an injected parse seam", () => {
    const result = parseEnvFile("/x/.env", {
      readFileSync: () => "raw",
      parse: (src) => ({ SRC: src }),
    });
    assert.deepEqual(result.parsed, { SRC: "raw" });
  });
});

describe("launch-env mergeLaunchEnv", () => {
  it("applies new keys from the file", () => {
    const { env, loadedKeys, skippedKeys } = mergeLaunchEnv({ PATH: "/usr/bin" }, { GEMINI_API_KEY: "abc" });
    assert.equal(env.GEMINI_API_KEY, "abc");
    assert.equal(env.PATH, "/usr/bin");
    assert.deepEqual(loadedKeys, ["GEMINI_API_KEY"]);
    assert.deepEqual(skippedKeys, []);
  });

  it("lets an exported shell var win over the file", () => {
    const { env, loadedKeys, skippedKeys } = mergeLaunchEnv({ GEMINI_API_KEY: "shell" }, { GEMINI_API_KEY: "file" });
    assert.equal(env.GEMINI_API_KEY, "shell");
    assert.deepEqual(loadedKeys, []);
    assert.deepEqual(skippedKeys, ["GEMINI_API_KEY"]);
  });

  it("treats a base key whose value is undefined as absent", () => {
    const { env, loadedKeys } = mergeLaunchEnv({ GEMINI_API_KEY: undefined }, { GEMINI_API_KEY: "file" });
    assert.equal(env.GEMINI_API_KEY, "file");
    assert.deepEqual(loadedKeys, ["GEMINI_API_KEY"]);
  });

  it("handles an empty parsed object", () => {
    const base = { PATH: "/usr/bin" };
    const { env, loadedKeys, skippedKeys } = mergeLaunchEnv(base, {});
    assert.deepEqual(env, base);
    assert.deepEqual(loadedKeys, []);
    assert.deepEqual(skippedKeys, []);
  });

  it("does not mutate the base env", () => {
    const base = { PATH: "/usr/bin" };
    mergeLaunchEnv(base, { FOO: "bar" });
    assert.deepEqual(base, { PATH: "/usr/bin" });
    assert.equal("FOO" in base, false);
  });

  it("partitions mixed new / shell-defined keys", () => {
    const { loadedKeys, skippedKeys } = mergeLaunchEnv({ A: "shell" }, { A: "file", B: "file" });
    assert.deepEqual(loadedKeys, ["B"]);
    assert.deepEqual(skippedKeys, ["A"]);
  });
});

describe("launch-env describeLaunchEnvLoad", () => {
  it("returns null when the file does not exist", () => {
    assert.equal(describeLaunchEnvLoad({ path: "/x/.env", exists: false, loadedKeys: [], skippedKeys: [] }), null);
  });

  it("returns null when the file exists but contributed nothing and shadowed nothing", () => {
    assert.equal(describeLaunchEnvLoad({ path: "/x/.env", exists: true, loadedKeys: [], skippedKeys: [] }), null);
  });

  it("reports the loaded key names (values never appear)", () => {
    const msg = describeLaunchEnvLoad({ path: "/x/.env", exists: true, loadedKeys: ["GEMINI_API_KEY"], skippedKeys: [] });
    assert.equal(msg, "Loaded 1 var(s) from /x/.env: GEMINI_API_KEY");
  });

  it("notes how many keys the shell kept", () => {
    const msg = describeLaunchEnvLoad({ path: "/x/.env", exists: true, loadedKeys: ["A"], skippedKeys: ["B", "C"] });
    assert.equal(msg, "Loaded 1 var(s) from /x/.env: A (2 kept from shell env)");
  });

  it("explains a file whose every key was already set in the shell", () => {
    const msg = describeLaunchEnvLoad({ path: "/x/.env", exists: true, loadedKeys: [], skippedKeys: ["A", "B"] });
    assert.equal(msg, "Found /x/.env, but all 2 var(s) were already set in the shell env");
  });

  it("caps a long key list with an ellipsis", () => {
    const loadedKeys = ["A", "B", "C", "D"];
    const msg = describeLaunchEnvLoad({ path: "/x/.env", exists: true, loadedKeys, skippedKeys: [] }, 2);
    assert.equal(msg, "Loaded 4 var(s) from /x/.env: A, B, …");
  });
});

// A `.env` the sandbox can write must not set the next launch's environment.
describe("launch-env findContainingWorkspace", () => {
  const { posix } = path;
  it("matches the workspace itself and anything under it", () => {
    assert.equal(findContainingWorkspace("/home/u/mulmoclaude", ["/home/u/mulmoclaude"], posix), "/home/u/mulmoclaude");
    assert.equal(findContainingWorkspace("/home/u/mulmoclaude/data/x", ["/home/u/mulmoclaude"], posix), "/home/u/mulmoclaude");
    assert.equal(findContainingWorkspace("/home/u/mulmoclaude/..x", ["/home/u/mulmoclaude"], posix), "/home/u/mulmoclaude");
  });

  it("does not match a sibling sharing the prefix, the parent, or an unrelated dir", () => {
    assert.equal(findContainingWorkspace("/home/u/mulmoclaude2", ["/home/u/mulmoclaude"], posix), null);
    assert.equal(findContainingWorkspace("/home/u", ["/home/u/mulmoclaude"], posix), null);
    assert.equal(findContainingWorkspace("/srv/app", ["/home/u/mulmoclaude"], posix), null);
  });

  it("returns the first workspace that contains it, and null for no candidates", () => {
    assert.equal(findContainingWorkspace("/b/sub", ["/a", "/b"], posix), "/b");
    assert.equal(findContainingWorkspace("/a", [], posix), null);
  });

  it("compares Windows paths case-insensitively and across drives", () => {
    const win = path.win32;
    assert.equal(findContainingWorkspace("c:\\users\\me\\mulmoclaude\\sub", ["C:\\Users\\Me\\mulmoclaude"], win), "C:\\Users\\Me\\mulmoclaude");
    assert.equal(findContainingWorkspace("D:\\Users\\Me\\mulmoclaude", ["C:\\Users\\Me\\mulmoclaude"], win), null);
  });

  it("names the file and the workspace in the warning", () => {
    const msg = describeIgnoredLaunchEnv("/ws/.env", "/ws");
    assert.ok(msg.includes("/ws/.env") && msg.includes("(/ws)"), msg);
  });
});

describe("launch-env planLaunchEnv", () => {
  const hostPath = (value: string) => path.resolve(value);
  const parsed = { FOO: "1" };
  it("loads the file when the launch dir is outside the workspace", () => {
    const plan = planLaunchEnv({ launchDir: hostPath("/srv/app"), processEnv: { MULMOCLAUDE_WORKSPACE_PATH: hostPath("/ws") }, parsed });
    assert.deepEqual(plan, { parsed, ignoredBy: null });
  });

  it("refuses the file when the shell puts the workspace at or above the launch dir", () => {
    const processEnv = { MULMOCLAUDE_WORKSPACE_PATH: hostPath("/ws") };
    assert.deepEqual(planLaunchEnv({ launchDir: hostPath("/ws"), processEnv, parsed }), { parsed: {}, ignoredBy: hostPath("/ws") });
    assert.deepEqual(planLaunchEnv({ launchDir: hostPath("/ws/a"), processEnv, parsed }), { parsed: {}, ignoredBy: hostPath("/ws") });
  });

  it("refuses the file when it would itself make the launch dir the workspace", () => {
    const plan = planLaunchEnv({ launchDir: hostPath("/srv/app"), processEnv: {}, parsed: { MULMOCLAUDE_WORKSPACE_PATH: "." } });
    assert.equal(plan.ignoredBy, hostPath("/srv/app"));
    assert.deepEqual(plan.parsed, {});
  });

  it("still refuses the file when it moves the workspace away from the shell's one", () => {
    const plan = planLaunchEnv({
      launchDir: hostPath("/ws"),
      processEnv: { MULMOCLAUDE_WORKSPACE_PATH: hostPath("/ws") },
      parsed: { MULMOCLAUDE_WORKSPACE_PATH: hostPath("/elsewhere") },
    });
    assert.equal(plan.ignoredBy, hostPath("/ws"));
  });

  // The shell's empty value wins the merge, so the file's workspace never takes effect.
  it("judges the file's workspace as the merge would apply it, an empty shell value included", () => {
    const fileValues = { MULMOCLAUDE_WORKSPACE_PATH: ".", COLOR: "blue" };
    const plan = planLaunchEnv({ launchDir: hostPath("/srv/app"), processEnv: { MULMOCLAUDE_WORKSPACE_PATH: "" }, parsed: fileValues });
    assert.deepEqual(plan, { parsed: fileValues, ignoredBy: null });
  });

  it("compares through realPath, so a symlinked launch dir into the workspace is caught", () => {
    const realPath = (value: string) => (value === hostPath("/link") ? hostPath("/ws/sub") : value);
    const plan = planLaunchEnv({ launchDir: hostPath("/link"), processEnv: { MULMOCLAUDE_WORKSPACE_PATH: hostPath("/ws") }, parsed, realPath });
    assert.equal(plan.ignoredBy, hostPath("/ws"));
  });
});
