// Non-string fields in the hand-edited `config/reference-dirs.json`.
//
// These used to reach the validators via `String(value)`, so an object arrived
// as the literal "[object Object]" — usable as a label, and echoed back in the
// error text as if the user had typed it.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "fs";
import path from "path";
import { homedir } from "os";
import {
  buildReferenceDirsPrompt,
  loadReferenceDirs,
  planReferenceDirs,
  referenceDirMountArgs,
  resolveReferenceDir,
  validateReferenceDirs,
} from "../../server/workspace/reference-dirs.ts";
import { log } from "../../server/system/logger/index.ts";
import { toDockerSource } from "../../server/agent/dockerMount.ts";
import { makeTempDir, makeUnblockedTempDir } from "../helpers/tempDir.js";

// The fixtures below are real directories, so the host spells them. The mount
// helper rewrites separators and strips the drive letter for `win32` only, and
// `isSensitiveMountPath` picks `path.win32` / `path.posix` from the same value —
// so a fixed "linux" feeds Windows paths to POSIX rules, where `resolve()` treats
// them as RELATIVE and prefixes the cwd. The blocklist then matches nothing and a
// symlink escape reads as allowed (#3218). Production always passes
// `process.platform`.
const HOST_PLATFORM = process.platform;

// A directory NAME holding a colon or a comma is ordinary on POSIX and forbidden
// by NTFS, so these fixtures cannot be created on Windows — the rule they pin is
// about POSIX filenames reaching a docker flag.
const posixFilenamesOnly = { skip: process.platform === "win32" };

function tmpRoot(): string {
  const dir = makeTempDir("reference-dirs-");
  mkdirSync(path.join(dir, "config"), { recursive: true });
  return dir;
}

function writeConfig(root: string, data: unknown): void {
  writeFileSync(path.join(root, "config", "reference-dirs.json"), JSON.stringify(data), "utf-8");
}

/** A real, mountable directory — entries pointing at one survive validation.
 *  NOT under `tmpdir()`, which on macOS resolves below `/var` and is rejected
 *  for the wrong reason; and no longer under `$HOME` either, because a
 *  sandboxed reviewer gets EPERM there and the whole file stops running for
 *  them (#3196). `makeUnblockedTempDir` owns that choice now. */
function realDir(): string {
  return makeUnblockedTempDir("mulmoclaude-test-ref-");
}

/** A symlink whose own PATH is unblocked, so only its TARGET can reject it.
 *  The validator takes no seam, by design — it is the rule the server enforces —
 *  so the fixture has to satisfy the real blocklist rather than an injected one. */
function realSymlinkTo(target: string): string {
  const link = path.join(makeUnblockedTempDir("mulmoclaude-test-ref-link-"), "innocent-notes");
  symlinkSync(target, link);
  return link;
}

describe("loadReferenceDirs — non-string fields", () => {
  it("falls back to the basename when label is an object", () => {
    const root = tmpRoot();
    const target = realDir();
    writeConfig(root, [{ hostPath: target, label: { text: "nope" } }]);
    const entries = loadReferenceDirs(root);
    assert.equal(entries.length, 1);
    const [entry] = entries;
    assert.ok(entry);
    assert.equal(entry.label, path.basename(target));
    assert.doesNotMatch(entry.label, /\[object Object\]/);
  });

  it("falls back to the basename when label is an array", () => {
    const root = tmpRoot();
    const target = realDir();
    writeConfig(root, [{ hostPath: target, label: ["a", "b"] }]);
    const entries = loadReferenceDirs(root);
    assert.equal(entries.length, 1);
    const [entry] = entries;
    assert.ok(entry);
    assert.equal(entry.label, path.basename(target));
  });

  it("keeps a string label as-is", () => {
    const root = tmpRoot();
    const target = realDir();
    writeConfig(root, [{ hostPath: target, label: "docs" }]);
    const entries = loadReferenceDirs(root);
    assert.equal(entries.length, 1);
    const [entry] = entries;
    assert.ok(entry);
    assert.equal(entry.label, "docs");
  });

  it("rejects an entry whose hostPath is an object", () => {
    const root = tmpRoot();
    writeConfig(root, [{ hostPath: { dir: "/tmp" }, label: "x" }]);
    assert.deepEqual(loadReferenceDirs(root), []);
  });
});

describe("system directory blocklist — per platform", () => {
  /** The system dir this OS is expected to block. `null` means we have nothing
   *  reliable to assert on (a Windows box exposing neither SystemRoot nor
   *  windir), so those cases skip rather than assert something false. */
  const blockedSystemDir = (): string | null => {
    if (process.platform === "win32") return process.env.SystemRoot ?? process.env.windir ?? null;
    return "/etc";
  };

  const NO_SYSTEM_DIR = "no system dir to assert on (Windows without SystemRoot/windir)";

  const isBlocked = (hostPath: string): boolean => "error" in validateReferenceDirs([{ hostPath, label: "x" }]);

  it("blocks this platform's system directory", (ctx) => {
    const dir = blockedSystemDir();
    if (dir === null) {
      ctx.skip(NO_SYSTEM_DIR);
      return;
    }
    assert.ok(isBlocked(dir), `expected ${dir} to be blocked`);
  });

  it("blocks a subdirectory of it too", (ctx) => {
    const dir = blockedSystemDir();
    if (dir === null) {
      ctx.skip(NO_SYSTEM_DIR);
      return;
    }
    const sub = path.join(dir, "sub");
    assert.ok(isBlocked(sub), `expected ${sub} to be blocked`);
  });

  it("does NOT block a sibling whose name merely starts the same way", (ctx) => {
    // `/etc-backup` must not be swallowed by `/etc`'s subtree — that is what
    // the `+ path.sep` guard in isAtOrUnder buys.
    const dir = blockedSystemDir();
    if (dir === null) {
      ctx.skip(NO_SYSTEM_DIR);
      return;
    }
    const sibling = `${dir}-backup`;
    assert.ok(!isBlocked(sibling), `expected ${sibling} to validate`);
  });

  it("blocks the lowercase spelling on Windows (case-insensitive filesystem)", (ctx) => {
    // POSIX filesystems really are case-sensitive, so there is nothing to assert.
    if (process.platform !== "win32") {
      ctx.skip("win32 only");
      return;
    }
    const dir = blockedSystemDir();
    if (dir === null) {
      ctx.skip(NO_SYSTEM_DIR);
      return;
    }
    assert.ok(isBlocked(dir.toLowerCase()), `expected ${dir.toLowerCase()} to be blocked`);
  });
});

describe("validateReferenceDirs — error text", () => {
  it("does not echo [object Object] back as the offending path", () => {
    const result = validateReferenceDirs([{ hostPath: { nested: true } }]);
    assert.ok("error" in result);
    assert.doesNotMatch(result.error, /\[object Object\]/);
  });

  it("still reports a genuine string path in the error", () => {
    // The filesystem root is blocked on every platform, so this test says
    // nothing about which system dirs a given OS blocks — see the
    // platform-specific suite below for that.
    const blocked = path.parse(path.resolve(".")).root;
    const result = validateReferenceDirs([{ hostPath: blocked }]);
    assert.ok("error" in result);
    assert.ok(result.error.includes(blocked), `expected the error to echo ${blocked}, got: ${result.error}`);
  });

  // The wording is the HTTP response body, so it is pinned verbatim: the
  // generic `validateEntryList` behind this wrapper must not reword it.
  it("reports a non-array input", () => {
    assert.deepEqual(validateReferenceDirs("/tmp"), { error: "expected an array" });
  });

  it("names the offending entry by index", () => {
    const result = validateReferenceDirs([{ hostPath: path.join(homedir(), "docs"), label: "docs" }, { hostPath: "relative/path" }]);
    assert.deepEqual(result, { error: 'entry 1: invalid or blocked path "relative/path"' });
  });

  it("accepts exactly 20 entries", () => {
    const result = validateReferenceDirs(capCandidates(20));
    assert.ok(!("error" in result), `expected 20 entries to pass, got: ${JSON.stringify(result)}`);
    assert.equal(result.entries.length, 20);
  });

  it("rejects 21 entries with the cap in the message", () => {
    assert.deepEqual(validateReferenceDirs(capCandidates(21)), { error: "too many entries (max 20)" });
  });
});

/** Absolute, non-sensitive, uniquely-labelled paths. They need not exist —
 *  `validateReferenceDirs` checks shape, not the filesystem. */
function capCandidates(count: number): unknown[] {
  return Array.from({ length: count }, (_unused, i) => ({
    hostPath: path.join(homedir(), `mulmoclaude-cap-${i}`),
    label: `cap-${i}`,
  }));
}

// The mount args and the system prompt derive from the SAME entry list and used
// to disagree: an entry that could not be mounted was still named to the agent
// as a readable container path (#3194). That is worse than the equivalent
// divergence on `/api/sandbox` — that one misleads a human who can go and look,
// this one misleads the agent, which acts on it.
describe("planReferenceDirs — the prompt may only name what is reachable", () => {
  const scratch = (): string => makeTempDir("reference-dirs-plan-");

  // These fixtures live in a temp directory, which on macOS resolves under
  // `/private/var` — on the real blocklist. The plan resolves every entry now
  // (#3200), so without this seam every case here would be dropped for the one
  // reason it is not about (#3196).
  const NO_SYSTEM_BLOCK = { sensitive: { systemBlocked: [] } };

  const promptLines = (prompt: string): string[] => prompt.split("\n").filter((line) => line.startsWith("- "));

  it("under Docker, an inexpressible path is neither mounted nor offered", posixFilenamesOnly, () => {
    const root = scratch();
    const ok = path.join(root, "ok");
    // Only a path holding BOTH a colon and a comma defeats every docker flag.
    const inexpressible = path.join(root, "bad:with,both");
    mkdirSync(ok, { recursive: true });
    mkdirSync(inexpressible, { recursive: true });
    const entries = [
      { hostPath: ok, label: "ok" },
      { hostPath: inexpressible, label: "bad" },
    ];

    const plan = planReferenceDirs(entries, true, HOST_PLATFORM, NO_SYSTEM_BLOCK);
    assert.deepEqual(
      plan.available.map((entry) => entry.label),
      ["ok"],
    );
    assert.deepEqual(
      plan.skipped.map(({ entry }) => entry.label),
      ["bad"],
    );

    const lines = promptLines(buildReferenceDirsPrompt(entries, true, HOST_PLATFORM, NO_SYSTEM_BLOCK));
    assert.equal(lines.length, 1, "the agent is told about exactly the one that mounted");
    assert.match(lines[0] ?? "", /— ok$/);
  });

  it("under Docker, a directory that no longer exists is neither mounted nor offered", () => {
    const root = scratch();
    const entries = [{ hostPath: path.join(root, "gone"), label: "gone" }];
    assert.deepEqual(planReferenceDirs(entries, true, HOST_PLATFORM, NO_SYSTEM_BLOCK).available, []);
    assert.equal(buildReferenceDirsPrompt(entries, true, HOST_PLATFORM, NO_SYSTEM_BLOCK), "", "no section at all when nothing is reachable");
  });

  it("the mount arguments and the prompt agree entry for entry", posixFilenamesOnly, () => {
    const root = scratch();
    const ok = path.join(root, "ok");
    mkdirSync(ok, { recursive: true });
    const entries = [
      { hostPath: ok, label: "ok" },
      { hostPath: path.join(root, "gone"), label: "gone" },
      { hostPath: path.join(root, "bad:with,both"), label: "bad" },
    ];
    mkdirSync(path.join(root, "bad:with,both"), { recursive: true });

    const plan = planReferenceDirs(entries, true, HOST_PLATFORM, NO_SYSTEM_BLOCK);
    const mountedTargets = plan.args.filter((arg) => arg !== "-v" && arg !== "--mount").length;
    assert.equal(mountedTargets, plan.available.length, "one mount per available entry");
    assert.equal(promptLines(buildReferenceDirsPrompt(entries, true, HOST_PLATFORM, NO_SYSTEM_BLOCK)).length, plan.available.length);
  });

  // The two skips are not the same news. A directory the user deleted is
  // ordinary; a path no docker flag can carry will never work until it is
  // renamed, so it keeps the `warn` it had before both became one code path.
  it("distinguishes a missing directory from an unmountable one", posixFilenamesOnly, () => {
    const root = scratch();
    const unmountable = path.join(root, "bad:with,both");
    mkdirSync(unmountable, { recursive: true });
    const entries = [
      { hostPath: path.join(root, "gone"), label: "gone" },
      { hostPath: unmountable, label: "bad" },
    ];

    const { skipped } = planReferenceDirs(entries, true, HOST_PLATFORM, NO_SYSTEM_BLOCK);
    assert.deepEqual(
      skipped.map(({ entry, kind }) => [entry.label, kind]),
      [
        ["gone", "missing"],
        ["bad", "unmountable"],
      ],
    );
  });

  // Pinning `kind` alone is not enough: it is the intermediate value, and the
  // thing that regressed was the DISPATCH. A test over the discriminator stays
  // green if the log site is changed to always-info, which is exactly how the
  // regression got in. So assert the levels the spawn path actually writes.
  it("writes unmountable at warn and missing at info", posixFilenamesOnly, () => {
    const root = scratch();
    const unmountable = path.join(root, "bad:with,both");
    mkdirSync(unmountable, { recursive: true });
    const entries = [
      { hostPath: path.join(root, "gone"), label: "gone" },
      { hostPath: unmountable, label: "bad" },
    ];

    const originalInfo = log.info;
    const originalWarn = log.warn;
    const info: string[] = [];
    const warn: string[] = [];
    log.info = (_namespace, _message, data) => void info.push(String((data as { path?: string } | undefined)?.path ?? ""));
    log.warn = (_namespace, _message, data) => void warn.push(String((data as { path?: string } | undefined)?.path ?? ""));
    try {
      referenceDirMountArgs(entries, HOST_PLATFORM, NO_SYSTEM_BLOCK);
    } finally {
      log.info = originalInfo;
      log.warn = originalWarn;
    }

    assert.deepEqual(info, [path.join(root, "gone")], "a directory that went away is ordinary news");
    assert.deepEqual(warn, [unmountable], "a path that can never mount until renamed is not");
  });

  // Without Docker there is no mount at all: the agent reads the host path
  // directly, so a path docker could not express is perfectly reachable.
  it("without Docker, a colon-and-comma path is still offered", posixFilenamesOnly, () => {
    const root = scratch();
    const awkward = path.join(root, "fine:without,docker");
    mkdirSync(awkward, { recursive: true });
    const entries = [{ hostPath: awkward, label: "awkward" }];

    assert.deepEqual(
      planReferenceDirs(entries, false, HOST_PLATFORM, NO_SYSTEM_BLOCK).available.map((entry) => entry.label),
      ["awkward"],
    );
    assert.equal(promptLines(buildReferenceDirsPrompt(entries, false, HOST_PLATFORM, NO_SYSTEM_BLOCK)).length, 1);
  });

  it("without Docker, a directory that no longer exists is still dropped", () => {
    const root = scratch();
    const entries = [{ hostPath: path.join(root, "gone"), label: "gone" }];
    assert.deepEqual(planReferenceDirs(entries, false, HOST_PLATFORM, NO_SYSTEM_BLOCK).available, []);
    assert.equal(buildReferenceDirsPrompt(entries, false, HOST_PLATFORM, NO_SYSTEM_BLOCK), "");
  });
});

// A reference directory is validated by its SPELLING and then used by following
// it. `isSensitiveMountPath` is lexical by contract, so it cannot see through a
// symlink — while Docker binds the target and the file API serves out of it.
// Measured against the daemon before fixing: `-v <symlink>:/mnt/readonly/x:ro`
// printed the blocked directory's contents inside the container (#3200).
describe("resolveReferenceDir — the blocklist must see what the path POINTS AT", () => {
  /** A fixture tree with `link` -> `secrets`, plus a plain directory.
   *
   *  Two properties make these tests mean something, and both are enforced here
   *  rather than left to each call site — three separate assertions in this PR
   *  passed for the wrong reason before they were:
   *
   *  1. The tree sits somewhere the REAL blocklist ALLOWS, asserted below. So a
   *     call that forgets the injected options OFFERS the entry and the test goes
   *     red. The old fixture sat in `tmpdir()`, which is `/var/...` on macOS and
   *     blocked outright — every assertion passed whether or not the rule under
   *     test worked, and the same test failed on Linux where `/tmp` is allowed.
   *  2. The injected list holds the REALPATH of `secrets`, because the rule
   *     compares resolved paths and macOS resolves `/tmp` to `/private/tmp`.
   *
   *  `plan` / `prompt` / `resolve` are returned pre-bound so the seam cannot be
   *  dropped by accident — which is what happened, twice. */
  const fixture = () => {
    const root = makeUnblockedTempDir("reference-dirs-symlink-");
    const secrets = path.join(root, "secrets");
    const plain = path.join(root, "plain");
    mkdirSync(secrets, { recursive: true });
    mkdirSync(plain, { recursive: true });
    const link = path.join(root, "innocent-notes");
    symlinkSync(secrets, link);
    const options = { sensitive: { home: path.join(root, "home"), platform: HOST_PLATFORM, systemBlocked: [realpathSync(secrets)] } };

    assert.equal(
      resolveReferenceDir(link).kind,
      "ok",
      "the fixture must be ALLOWED by the real blocklist, or a test that drops the injected options passes without exercising anything",
    );

    return {
      link,
      plain,
      realSecrets: realpathSync(secrets),
      options,
      plan: (entries: { hostPath: string; label: string }[], useDocker: boolean) => planReferenceDirs(entries, useDocker, HOST_PLATFORM, options),
      prompt: (entries: { hostPath: string; label: string }[], useDocker: boolean) => buildReferenceDirsPrompt(entries, useDocker, HOST_PLATFORM, options),
    };
  };

  /** Same shape with nothing blocked, for the cases about resolution itself. */
  const allowAll = (root: string) => ({ sensitive: { home: path.join(root, "home"), platform: HOST_PLATFORM, systemBlocked: [] } });

  /** The container half of a `-v host:container:ro` argument. Sliced off the
   *  known source rather than split on ":", which a Windows drive letter carries. */
  const containerHalf = (arg: string | undefined, source: string): string | undefined => arg?.slice(source.length + 1).replace(/:ro$/, "");

  it("reports the real location of an ordinary directory", () => {
    const { plain, options } = fixture();
    assert.deepEqual(resolveReferenceDir(plain, options), { kind: "ok", realPath: realpathSync(plain) });
  });

  it("refuses a name whose target is blocked, and names the target", () => {
    const { link, realSecrets, options } = fixture();
    const target = resolveReferenceDir(link, options);

    assert.equal(target.kind, "blocked");
    // The real path has to travel with the verdict: the entry's own spelling
    // looks innocent, so a log naming only that would say nothing useful.
    assert.equal(target.kind === "blocked" ? target.realPath : "", realSecrets);
  });

  // `ſ` is `s` to a case-insensitive macOS disk but not to `toLowerCase`, so only the name on disk gives it away.
  ["SECRETS", "\u017fecrets"].forEach((spelling) => {
    it(`refuses a blocked directory spelled ${spelling}, where the disk takes it for the same one`, (context) => {
      const { realSecrets, options, plan } = fixture();
      const respelled = path.join(path.dirname(realSecrets), spelling);
      if (!existsSync(respelled)) {
        context.skip("this disk tells the two names apart");
        return;
      }
      assert.equal(resolveReferenceDir(respelled, options).kind, "blocked");
      assert.deepEqual(plan([{ hostPath: respelled, label: "notes" }], true).args, []);
    });
  });

  it("reports a path that does not resolve as missing", () => {
    const { plain, options } = fixture();
    assert.deepEqual(resolveReferenceDir(path.join(plain, "gone"), options), { kind: "missing" });
  });

  describe("planReferenceDirs", () => {
    it("neither mounts nor offers a directory that resolves somewhere blocked", () => {
      const { link, plan } = fixture();
      const result = plan([{ hostPath: link, label: "notes" }], true);

      assert.deepEqual(result.args, [], "nothing may be bound");
      assert.deepEqual(result.available, [], "and the agent must not be told it is readable");
      assert.equal(result.skipped[0]?.kind, "blocked");
    });

    // WITHOUT Docker there is no mount to get wrong — and the hole is the same
    // size, because the prompt hands the agent this host path and the agent's
    // own reads follow the symlink exactly as Docker would.
    it("does not offer it without Docker either", () => {
      const { link, plan, prompt } = fixture();
      const entries = [{ hostPath: link, label: "notes" }];

      assert.deepEqual(plan(entries, false).available, []);
      assert.equal(prompt(entries, false), "", "and no prompt section names it");
    });

    // Binding the entry's own spelling is what let the symlink redirect the
    // mount after the blocklist had passed it.
    it("binds the RESOLVED path for a directory it does allow", () => {
      const root = makeTempDir("reference-dirs-allowed-link-");
      const real = path.join(root, "real-notes");
      const link = path.join(root, "notes-link");
      mkdirSync(real, { recursive: true });
      symlinkSync(real, link);

      const plan = planReferenceDirs([{ hostPath: link, label: "notes" }], true, HOST_PLATFORM, allowAll(root));
      const expectedSource = toDockerSource(realpathSync(real), HOST_PLATFORM);

      assert.ok(plan.args[1]?.startsWith(`${expectedSource}:`), `the bind source must be what the link points at, got ${plan.args[1]}`);
      assert.equal(plan.available.length, 1, "an allowed target still mounts");
    });

    it("keeps the container path stable when the link is repointed", () => {
      const root = makeTempDir("reference-dirs-repoint-");
      const first = path.join(root, "a");
      const second = path.join(root, "b");
      const link = path.join(root, "current");
      mkdirSync(first, { recursive: true });
      mkdirSync(second, { recursive: true });
      symlinkSync(first, link);
      const entries = [{ hostPath: link, label: "current" }];

      const beforeRepoint = containerHalf(
        planReferenceDirs(entries, true, HOST_PLATFORM, allowAll(root)).args[1],
        toDockerSource(realpathSync(first), HOST_PLATFORM),
      );
      rmSync(link);
      symlinkSync(second, link);
      const afterRepoint = containerHalf(
        planReferenceDirs(entries, true, HOST_PLATFORM, allowAll(root)).args[1],
        toDockerSource(realpathSync(second), HOST_PLATFORM),
      );

      // The container path is hashed from the entry's own spelling, so the agent
      // keeps reading the same place when the user repoints the link on purpose.
      assert.equal(beforeRepoint, afterRepoint);
      assert.ok(beforeRepoint, "and it is actually mounted");
    });

    // `missing` is routine; `blocked` is the shape a symlink escape takes and
    // must not read as routine in the log.
    it("classifies a blocked path as its own kind, not as missing", () => {
      const { link, plan } = fixture();
      const result = plan([{ hostPath: link, label: "notes" }], true);

      assert.equal(result.skipped[0]?.kind, "blocked");
      assert.notEqual(result.skipped[0]?.kind, "missing", "it must not be dispatched to the quiet log level");
      assert.match(result.skipped[0]?.reason ?? "", /resolves to .*must never see/);
    });
  });

  describe("validateReferenceDirs — save time", () => {
    // The real blocklist applies here: validateEntry takes no seam by design,
    // because it is the rule the running server enforces. `/etc` is on it.
    it("refuses an entry pointing at a blocked directory", (ctx) => {
      if (process.platform === "win32") {
        ctx.skip("POSIX /etc only");
        return;
      }
      // The LINK sits somewhere unblocked, so the lexical check on its own
      // spelling passes and only the resolved check can reject it. A fixture in
      // a temp directory would be refused for being under `/var`, which is the
      // wrong reason and leaves this assertion green with the fix removed.
      const link = realSymlinkTo("/etc");
      const control = validateReferenceDirs([{ hostPath: path.dirname(link), label: "ctl" }]);
      assert.ok(!("error" in control), "the fixture's own location must not be blocked, or this proves nothing");

      const result = validateReferenceDirs([{ hostPath: link, label: "notes" }]);
      assert.ok("error" in result, `expected a symlink to /etc to be refused, got ${JSON.stringify(result)}`);
    });

    // A directory can legitimately be absent right now — an external drive, a
    // network share. Requiring resolution would turn "not plugged in today" into
    // "cannot be configured", and `planReferenceDirs` already skips it per turn.
    it("still accepts a path that does not exist yet", () => {
      const absent = path.join(path.sep, "opt", "mulmoclaude-absent-fixture");
      const result = validateReferenceDirs([{ hostPath: absent, label: "later" }]);

      assert.ok(!("error" in result), `expected an absent path to validate, got ${JSON.stringify(result)}`);
    });
  });
});
