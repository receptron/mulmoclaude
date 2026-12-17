// What the sandbox sees of the host's Claude config (#3865).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  SHARED_CLAUDE_ENTRIES,
  hostConfigOverlap,
  sandboxClaudeConfigMounts,
  sharedEntriesToMount,
  type HostConfigEntry,
} from "../../server/agent/sandboxClaudeConfigPlan.js";

const HOST = "/home/u/.claude";
const SANDBOX = "/home/u/.mulmoclaude/sandbox-claude";
const COPY = "/tmp/stage/.claude.json";

const plan = (hostEntries: HostConfigEntry[]) =>
  sandboxClaudeConfigMounts({ hostConfigDir: HOST, sandboxConfigDir: SANDBOX, hostEntries, claudeJsonCopy: COPY });

describe("SHARED_CLAUDE_ENTRIES", () => {
  // Written out rather than derived, so dropping one from the production list goes red.
  it("is exactly the host config the sandbox reads", () => {
    assert.deepEqual([...SHARED_CLAUDE_ENTRIES].sort(), ["CLAUDE.md", "agents", "commands", "hooks", "output-styles", "plugins", "settings.json", "skills"]);
  });
});

describe("sharedEntriesToMount", () => {
  it("shares every listed entry that is a regular file or a directory", () => {
    const entries = SHARED_CLAUDE_ENTRIES.map((name, index): HostConfigEntry => ({ name, kind: index % 2 === 0 ? "file" : "directory" }));
    assert.deepEqual(sharedEntriesToMount(entries), entries);
  });

  it("never shares a link or other special file, even under a listed name", () => {
    assert.deepEqual(sharedEntriesToMount([{ name: "skills", kind: "other" }]), []);
  });

  it("never shares what the host keeps for itself", () => {
    const hostOnly = [".credentials.json", "projects", "todos", "shell-snapshots", "ide", "statsig", "history.jsonl", ".claude.json", "settings.local.json"];
    assert.deepEqual(sharedEntriesToMount(hostOnly.map((name) => ({ name, kind: "file" }))), []);
  });

  it("matches names exactly", () => {
    const nearMisses = ["Settings.json", "settings.json.bak", "plugins/", " skills", "./hooks"];
    assert.deepEqual(sharedEntriesToMount(nearMisses.map((name) => ({ name, kind: "directory" }))), []);
  });
});

describe("sandboxClaudeConfigMounts", () => {
  it("mounts the sandbox's own dir writable, shared entries read-only over it, and the .claude.json copy", () => {
    assert.deepEqual(
      plan([
        { name: "settings.json", kind: "file" },
        { name: "plugins", kind: "directory" },
      ]),
      [
        { hostPath: SANDBOX, containerPath: "/home/node/.claude", readOnly: false },
        { hostPath: path.join(HOST, "settings.json"), containerPath: "/home/node/.claude/settings.json", readOnly: true },
        { hostPath: path.join(HOST, "plugins"), containerPath: "/home/node/.claude/plugins", readOnly: true },
        { hostPath: COPY, containerPath: "/home/node/.claude.json", readOnly: false },
      ],
    );
  });

  it("mounts nothing under the host's config dir writable, whatever it holds", () => {
    const everything = [...SHARED_CLAUDE_ENTRIES, ".credentials.json", "projects"].map((name): HostConfigEntry => ({ name, kind: "file" }));
    const writable = plan(everything).filter((mount) => !mount.readOnly);
    assert.deepEqual(
      writable.map((mount) => mount.hostPath),
      [SANDBOX, COPY],
    );
  });

  it("mounts only the sandbox's own dir and the copy when the host config is empty", () => {
    assert.equal(plan([]).length, 2);
  });
});

describe("hostConfigOverlap", () => {
  const CONFIG = path.join(path.sep, "home", "user", ".claude");
  const JSON_FILE = path.join(path.sep, "home", "user", ".claude.json");
  const WORKSPACE = path.join(path.sep, "home", "user", "mulmoclaude");

  it("is null when the config and every writable source are apart", () => {
    assert.equal(hostConfigOverlap([CONFIG, JSON_FILE], [WORKSPACE, path.join(path.sep, "home", "user", ".mulmoclaude", "sandbox-claude")]), null);
  });

  it("finds a config inside a writable source", () => {
    const workspaceWithConfig = path.join(path.sep, "home", "user");
    assert.deepEqual(hostConfigOverlap([CONFIG], [workspaceWithConfig]), { config: CONFIG, writable: workspaceWithConfig });
    assert.deepEqual(hostConfigOverlap([JSON_FILE], [workspaceWithConfig]), { config: JSON_FILE, writable: workspaceWithConfig });
  });

  it("finds a writable source inside the config", () => {
    const inside = path.join(CONFIG, "workspace");
    assert.deepEqual(hostConfigOverlap([CONFIG], [inside]), { config: CONFIG, writable: inside });
  });

  it("finds the same path on both sides", () => {
    assert.deepEqual(hostConfigOverlap([CONFIG], [CONFIG]), { config: CONFIG, writable: CONFIG });
  });

  it("counts a child whose name starts with two dots as inside", () => {
    const child = path.join(CONFIG, "..hidden");
    assert.deepEqual(hostConfigOverlap([CONFIG], [child]), { config: CONFIG, writable: child });
  });

  it("does not mistake a shared name prefix for containment", () => {
    assert.equal(hostConfigOverlap([CONFIG], [`${CONFIG}-backup`]), null);
    assert.equal(hostConfigOverlap([CONFIG], [path.join(path.sep, "home", "user", ".cla")]), null);
  });
});
