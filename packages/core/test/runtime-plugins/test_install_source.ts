// What a user may type as an install source, and what each part becomes.

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { isExactVersion, packageFileName, parseInstallSource, sourceLabel } from "../../src/runtime-plugins/installSource.ts";

describe("parseInstallSource — npm", () => {
  it("reads a name, a scoped name, and an exact version or dist-tag after the last @", () => {
    assert.deepEqual(parseInstallSource("weather"), { ok: true, source: { kind: "npm", name: "weather", spec: null } });
    assert.deepEqual(parseInstallSource("@gui-chat-plugin/weather"), { ok: true, source: { kind: "npm", name: "@gui-chat-plugin/weather", spec: null } });
    assert.deepEqual(parseInstallSource("@gui-chat-plugin/weather@2.1.0"), {
      ok: true,
      source: { kind: "npm", name: "@gui-chat-plugin/weather", spec: "2.1.0" },
    });
    assert.deepEqual(parseInstallSource("  weather@next  "), { ok: true, source: { kind: "npm", name: "weather", spec: "next" } });
    assert.deepEqual(parseInstallSource("w@1.0.0-beta.1+build.5"), { ok: true, source: { kind: "npm", name: "w", spec: "1.0.0-beta.1+build.5" } });
  });

  it("refuses a range, which could resolve differently after the user confirmed", () => {
    for (const input of ["weather@^1.2.0", "weather@~1", "weather@1.x", "weather@>=1", "weather@1.2", "weather@*", "weather@"]) {
      const parsed = parseInstallSource(input);
      assert.equal(parsed.ok, false, input);
    }
  });

  it("accepts a leading underscore after a scope, where npm allows it, but not a leading dot", () => {
    assert.equal(parseInstallSource("@scope/_pkg").ok, true);
    for (const input of ["_pkg", "@scope/.pkg", "@scope/..", "@scope/."]) assert.equal(parseInstallSource(input).ok, false, input);
  });

  it("refuses the whole names npm reserves: its exclusions and Node's builtin modules", () => {
    for (const input of ["node_modules", "favicon.ico", "Favicon.ICO", "fs", "http", "_stream_duplex", "fs@1.0.0"])
      assert.equal(parseInstallSource(input).ok, false, input);
    for (const input of ["@scope/fs", "fs-extra", "http2-proxy", "constructor"]) assert.equal(parseInstallSource(input).ok, true, input);
  });

  it("refuses the special characters npm no longer accepts, and a leading hyphen only where npm does", () => {
    for (const input of ["a~b", "a*b", "@s~/p", "@s/p*", "~a", "*", "@*/p"]) assert.equal(parseInstallSource(input).ok, false, input);
    assert.equal(parseInstallSource("-pkg").ok, false);
    for (const input of ["@-scope/pkg", "@scope/-pkg", "@_scope/pkg"]) assert.equal(parseInstallSource(input).ok, true, input);
    for (const input of ["@.scope/pkg", "@./pkg", "@../pkg"]) assert.equal(parseInstallSource(input).ok, false, input);
  });

  it("refuses what npm would refuse as a name", () => {
    for (const input of ["Weather", ".hidden", "_private", "has space", "@scope", "@scope/", "/name", "a/b", "@a/b/c", "../x", "x".repeat(215), "名前"]) {
      assert.equal(parseInstallSource(input).ok, false, input);
    }
  });

  it("refuses what is not a string, or is empty", () => {
    for (const input of [undefined, null, 3, {}, [], "", "   "]) assert.equal(parseInstallSource(input).ok, false, JSON.stringify(input));
  });
});

describe("parseInstallSource — github", () => {
  it("reads owner/repo and an optional tag after #", () => {
    assert.deepEqual(parseInstallSource("github:receptron/weather-plugin"), {
      ok: true,
      source: { kind: "github", owner: "receptron", repo: "weather-plugin", tag: null },
    });
    assert.deepEqual(parseInstallSource("github:a/b.js#v1.2.0"), { ok: true, source: { kind: "github", owner: "a", repo: "b.js", tag: "v1.2.0" } });
    assert.deepEqual(parseInstallSource("github:a/b#release/2026-11"), { ok: true, source: { kind: "github", owner: "a", repo: "b", tag: "release/2026-11" } });
  });

  it("refuses a path that is not exactly owner/repo, or a tag that could climb", () => {
    for (const input of [
      "github:",
      "github:a",
      "github:a/",
      "github:/b",
      "github:a/b/c",
      "github:-a/b",
      "github:a/..",
      "github:a/.",
      "github:a/b#",
      "github:a/b#../x",
      "github:a/b#x/../y",
      "github:a/b#with space",
      "github:a/b#a//b",
      `github:${"a".repeat(40)}/b`,
    ]) {
      assert.equal(parseInstallSource(input).ok, false, input);
    }
  });
});

describe("parseInstallSource — a GitHub URL", () => {
  const github = (owner: string, repo: string, tag: string | null) => ({ ok: true, source: { kind: "github", owner, repo, tag } });

  it("reads a repository URL as its latest release", () => {
    for (const input of [
      "https://github.com/receptron/weather-plugin",
      "https://github.com/receptron/weather-plugin/",
      "https://github.com/receptron/weather-plugin.git",
      "https://www.github.com/receptron/weather-plugin",
      "https://github.com/receptron/weather-plugin/releases/latest",
      "https://github.com/receptron/weather-plugin?tab=readme-ov-file#install",
      "  https://github.com/receptron/weather-plugin  ",
      // The https default port; URL drops it, so this is the same address.
      "https://github.com:443/receptron/weather-plugin",
      "HTTPS://GITHUB.COM/receptron/weather-plugin",
      // URL turns a backslash into / for https, as a browser does.
      "https://github.com\\receptron\\weather-plugin",
    ]) {
      assert.deepEqual(parseInstallSource(input), github("receptron", "weather-plugin", null), input);
    }
  });

  it("reads a release URL as its tag, a tag with / or percent-encoding included", () => {
    assert.deepEqual(parseInstallSource("https://github.com/a/b/releases/tag/v0.1.0"), github("a", "b", "v0.1.0"));
    assert.deepEqual(parseInstallSource("https://github.com/a/b/releases/tag/release/2026-11"), github("a", "b", "release/2026-11"));
    assert.deepEqual(parseInstallSource("https://github.com/a/b/releases/tag/release%2F2026-11"), github("a", "b", "release/2026-11"));
    assert.deepEqual(parseInstallSource("https://github.com/a/b/releases/tag/v1.0.0%2Bbuild"), github("a", "b", "v1.0.0+build"));
    // Dot segments are resolved by the URL itself, as a browser would, before the tag is read.
    assert.deepEqual(parseInstallSource("https://github.com/a/b/releases/tag/x/../y"), github("a", "b", "y"));
  });

  it("refuses a URL that names no repository or release, or is not github.com over https", () => {
    for (const input of [
      "https://github.com",
      "https://github.com/",
      "https://github.com/a",
      "https://github.com/a/b/tree/main",
      "https://github.com/a/b/blob/main/README.md",
      "https://github.com/a/b/releases",
      "https://github.com/a/b/releases/tag",
      "https://github.com/a/b/releases/download/v1/b-1.0.0.tgz",
      "https://github.com/a/b/issues/1",
      "http://github.com/a/b",
      "https://github.com:8443/a/b",
      "https://gist.github.com/a/b",
      "https://evilgithub.com/a/b",
      "https://github.com.evil.example/a/b",
      "https://github.com./a/b",
      "https://gitlab.com/a/b",
      "https://user@github.com/a/b",
      "https://user:secret@github.com/a/b",
      "https://@github.com/a/b",
      "https://:@github.com/a/b",
      "https://github.com/a/b/releases/tag/v1%2",
      "ssh://git@github.com/a/b",
      "https://registry.npmjs.org/weather",
    ]) {
      assert.equal(parseInstallSource(input).ok, false, input);
    }
  });

  it("checks owner, repo and tag exactly as github: does", () => {
    for (const input of [
      "https://github.com/-a/b",
      "https://github.com/a/..",
      "https://github.com/a/b/releases/tag/..",
      "https://github.com/a/b/releases/tag/x%2F..%2Fy",
      "https://github.com/a/b/releases/tag/with%20space",
      // An empty segment inside the tag is kept, so it is refused as github:a/b#x//y is.
      "https://github.com/a/b/releases/tag/x//y",
      "https://github.com/a/b/releases//latest",
      "https://github.com//a/b",
      // A decoded # or / must not move the boundary between repo and tag, or owner and repo.
      "https://github.com/a/b%23c",
      "https://github.com/a%2Fx/b",
      "https://github.com/a/b%2Fc",
      `https://github.com/${"a".repeat(40)}/b`,
    ]) {
      assert.equal(parseInstallSource(input).ok, false, input);
    }
  });

  it("says which URLs it takes, rather than calling a URL a bad npm name", () => {
    const parsed = parseInstallSource("https://github.com/a/b/tree/main");
    assert.equal(parsed.ok, false);
    assert.ok(!parsed.ok && parsed.error.includes("releases/tag/<tag>"), !parsed.ok ? parsed.error : "");
    assert.ok(!parsed.ok && !parsed.error.includes("npm package name"));
  });

  it("leaves file: to the file parser, even written as file://", () => {
    const parsed = parseInstallSource(`file://${path.resolve("/tmp", "p-1.0.0.tgz")}`);
    assert.equal(parsed.ok && parsed.source.kind, "file");
  });
});

describe("parseInstallSource — file", () => {
  const ABS = path.resolve("/tmp", "plugins", "p-1.0.0.tgz");

  it("reads an absolute path to a .tgz, normalized", () => {
    assert.deepEqual(parseInstallSource(`file:${ABS}`), { ok: true, source: { kind: "file", path: ABS } });
    assert.deepEqual(parseInstallSource(`  file:${ABS}  `), { ok: true, source: { kind: "file", path: ABS } });
    // Joined by hand: path.join would normalize it before the parser saw it.
    const untidy = [path.dirname(ABS), "..", "plugins", ".", path.basename(ABS)].join(path.sep);
    assert.deepEqual(parseInstallSource(`file:${untidy}`), { ok: true, source: { kind: "file", path: ABS } });
  });

  it("refuses a relative path: core has no working directory to resolve it against", () => {
    for (const relative of ["p-1.0.0.tgz", "./p-1.0.0.tgz", "../p-1.0.0.tgz", "dist/p-1.0.0.tgz"]) {
      const parsed = parseInstallSource(`file:${relative}`);
      assert.ok(!parsed.ok && parsed.error.includes("absolute path"), relative);
    }
  });

  it("refuses what is not a .tgz, an empty path, and a NUL byte", () => {
    for (const bad of [path.resolve("/tmp/p"), path.resolve("/tmp/p.tar.gz.txt"), path.resolve("/tmp/p.TGZ"), path.resolve("/tmp/plugins")]) {
      const parsed = parseInstallSource(`file:${bad}`);
      assert.ok(!parsed.ok && parsed.error.includes(".tgz"), bad);
    }
    assert.equal(parseInstallSource("file:").ok, false);
    assert.equal(parseInstallSource(`file:${ABS.replace("p-1", "p\0-1")}`).ok, false);
  });

  it("is only the explicit prefix: a bare path is not read as a file", () => {
    assert.equal(parseInstallSource(ABS).ok, false);
    assert.equal(parseInstallSource("./p-1.0.0.tgz").ok, false);
  });
});

describe("sourceLabel and packageFileName", () => {
  it("label what was resolved, in the ledger's form", () => {
    assert.equal(sourceLabel({ kind: "npm", name: "@s/p", spec: null }, "1.2.3"), "npm:@s/p@1.2.3");
    assert.equal(sourceLabel({ kind: "github", owner: "o", repo: "r", tag: null }, "v2"), "github:o/r#v2");
    assert.equal(sourceLabel({ kind: "file", path: "/w/p-1.0.0.tgz" }, "/w/p-1.0.0.tgz"), "file:/w/p-1.0.0.tgz");
  });

  it("name the file as npm pack does", () => {
    assert.equal(packageFileName("@gui-chat-plugin/weather", "2.1.0"), "gui-chat-plugin-weather-2.1.0.tgz");
    assert.equal(packageFileName("weather", "0.1.0"), "weather-0.1.0.tgz");
  });
});

describe("isExactVersion", () => {
  it("accepts an exact version only", () => {
    for (const version of ["1.0.0", "0.0.1-rc.1", "10.20.30+meta"]) assert.equal(isExactVersion(version), true, version);
    for (const version of ["1.0", "latest", "^1.0.0", "1.0.0/../x", "", "v1.0.0"]) assert.equal(isExactVersion(version), false, version);
  });
});
