// The one check over every bind mount the sandbox starts with (#3865).

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mountBoundaryViolation, type BindMount, type MountBoundary } from "../../server/agent/sandboxMountBoundary.js";

const LOGIN = "/home/user/.claude/.credentials.json";
const BOUNDARY: MountBoundary = { login: [LOGIN], hostConfig: ["/home/user/.claude", "/home/user/.claude.json"] };
const asGiven = (source: string): readonly string[] => [source];
const check = (mounts: BindMount[], spellingsOf = asGiven) => mountBoundaryViolation(mounts, BOUNDARY, spellingsOf, "/");

describe("mountBoundaryViolation", () => {
  it("accepts the plan the sandbox normally runs with", () => {
    const mounts = [
      { source: "/home/user/mulmoclaude", readOnly: false },
      { source: "/home/user/.mulmoclaude/sandbox-claude", readOnly: false },
      { source: "/home/user/.claude/settings.json", readOnly: true },
      { source: "/home/user/.claude/plugins", readOnly: true },
      { source: "/tmp/mulmoclaude-sandbox-claude-json-x/.claude.json", readOnly: true },
    ];
    assert.equal(check(mounts), null);
  });

  it("refuses a source holding the login, read-only or not", () => {
    [true, false].forEach((readOnly) => {
      ["/home/user/.claude", "/home/user", "/", LOGIN].forEach((source) =>
        assert.deepEqual(check([{ source, readOnly }]), { source, reason: "holds the host's Claude login" }, source),
      );
    });
  });

  it("refuses a writable source overlapping the host config either way", () => {
    ["/home/user/.claude/hooks", "/home/user/.claude.json"].forEach((source) =>
      assert.equal(check([{ source, readOnly: false }])?.reason, "is writable and overlaps the host's Claude config", source),
    );
  });

  it("allows a read-only source inside the host config that does not hold the login", () => {
    assert.equal(check([{ source: "/home/user/.claude/hooks", readOnly: true }]), null);
  });

  it("judges a source by every spelling it has", () => {
    const linked = (source: string): readonly string[] =>
      source === "/home/user/mulmoclaude/config/marp-themes" ? [source, "/home/user/.claude/hooks"] : [source];
    const mounts = [{ source: "/home/user/mulmoclaude/config/marp-themes", readOnly: false }];
    assert.equal(check(mounts, linked)?.reason, "is writable and overlaps the host's Claude config");
    assert.equal(check(mounts), null);
  });

  it("does not take a name sharing a prefix for containment", () => {
    assert.equal(check([{ source: "/home/user/.claude-backup", readOnly: false }]), null);
    assert.equal(check([{ source: "/home/user/.claude/..hidden", readOnly: false }])?.reason, "is writable and overlaps the host's Claude config");
  });

  it("reports the first offending mount", () => {
    const mounts = [
      { source: "/home/user/mulmoclaude", readOnly: false },
      { source: "/home/user/.claude/hooks", readOnly: false },
      { source: "/home/user", readOnly: true },
    ];
    assert.equal(check(mounts)?.source, "/home/user/.claude/hooks");
  });
});
