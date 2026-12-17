// What the sandbox sees of the host's Claude config (#3865).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { SHARED_CLAUDE_ENTRIES, sandboxClaudeConfigMounts, sharedEntriesToMount, type HostConfigEntry } from "../../server/agent/sandboxClaudeConfigPlan.js";

const HOST = "/home/u/.claude";
const SANDBOX = "/home/u/.mulmoclaude/sandbox-claude";
const COPY = "/tmp/stage/.claude.json";

const plan = (hostEntries: HostConfigEntry[]) =>
  sandboxClaudeConfigMounts({ hostConfigDir: HOST, sandboxConfigDir: SANDBOX, hostEntries, claudeJsonCopy: COPY });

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
