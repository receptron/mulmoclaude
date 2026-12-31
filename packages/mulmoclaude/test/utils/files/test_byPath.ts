// `resolveByPath` — the host's half of presentDocument / presentHtml's `path`
// argument. The plugins' `classifyFilePath` says whether a value is SHAPED like
// a usable path; this says where it actually lands, which is the only place the
// current platform's rules apply.
//
// The workspace is redirected via HOME before the module is imported, matching
// the route tests' harness.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from "fs";
import { link, lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { startWhileHeld } from "../../helpers/heldDirectory.js";
import { isolateHome } from "../../helpers/isolatedHome.js";

type ByPathModule = typeof import("../../../server/utils/files/by-path.js");

type FileOpsUnderTest = ReturnType<ByPathModule["makeByPathFileOps"]>;

const MARKDOWN = [".md"] as const;

let tmpRoot: string;
let workspaceDir: string;
let restoreHome: () => void = () => {};
let resolveByPath: ByPathModule["resolveByPath"];
let fileOps: FileOpsUnderTest;

before(async () => {
  tmpRoot = await mkdtemp(path.join(tmpdir(), "mulmo-by-path-"));
  restoreHome = isolateHome(tmpRoot);

  const { workspacePath } = await import("../../../server/workspace/workspace.js");
  workspaceDir = workspacePath;
  const { resolveByPath: resolve, makeByPathFileOps } = await import("../../../server/utils/files/by-path.js");
  resolveByPath = resolve;
  fileOps = makeByPathFileOps(MARKDOWN);
  await writeFile(path.join(workspaceDir, "notes.md"), "# notes\n", "utf-8");
  mkdirSync(path.join(workspaceDir, "docs-dir.md"), { recursive: true });
});

after(async () => {
  restoreHome();
  await rm(tmpRoot, { recursive: true, force: true });
});

describe("resolveByPath", () => {
  it("resolves a relative path against the workspace", () => {
    assert.equal(resolveByPath("docs/design.md", MARKDOWN), path.join(workspaceDir, "docs/design.md"));
  });

  it("takes an absolute path as given", () => {
    assert.equal(resolveByPath("/Users/x/project/README.md", MARKDOWN), path.resolve("/Users/x/project/README.md"));
  });

  it("refuses the wrong extension, traversal and non-canonical segments", () => {
    assert.equal(resolveByPath("docs/design.txt", MARKDOWN), null);
    assert.equal(resolveByPath("../secret.md", MARKDOWN), null);
    assert.equal(resolveByPath("docs/../../secret.md", MARKDOWN), null);
    assert.equal(resolveByPath("/etc/../etc/passwd.md", MARKDOWN), null);
    assert.equal(resolveByPath("docs/./design.md", MARKDOWN), null);
    assert.equal(resolveByPath("docs//design.md", MARKDOWN), null);
    assert.equal(resolveByPath("", MARKDOWN), null);
    assert.equal(resolveByPath("docs/a\0.md", MARKDOWN), null);
  });

  // `classifyFilePath` recognises `C:\proj\x.md` on every platform, because the
  // value can arrive from a remote host. Resolving it HERE is a different
  // question: on POSIX, `path.resolve("C:/proj/x.md")` lands under the process
  // cwd, so accepting it would read and overwrite a file nobody named.
  it("refuses a Windows-drive path on a POSIX host", { skip: process.platform === "win32" }, () => {
    assert.equal(resolveByPath("C:/proj/notes.md", MARKDOWN), null);
    assert.equal(resolveByPath("C:\\proj\\notes.md", MARKDOWN), null);
  });

  // A single leading backslash is Windows ROOT-RELATIVE: `path.resolve` sends it
  // to the drive root there, so classifying it as workspace-relative would have
  // the shape check and the resolution disagree about where the file is.
  it("refuses a Windows root-relative path on a POSIX host", { skip: process.platform === "win32" }, () => {
    assert.equal(resolveByPath("\\dir\\notes.md", MARKDOWN), null);
  });
});

// The capability is handed to a plugin, so what it CANNOT do matters as much as
// what it can: it exists to read and re-save the one document a tool call
// named.
describe("makeByPathFileOps — refused operations", () => {
  it("rejects readDir and unlink as unsupported", async () => {
    await assert.rejects(() => fileOps.readDir("docs"), /does not support readDir/);
    await assert.rejects(() => fileOps.unlink("notes.md"), /does not support unlink/);
  });

  it("refuses to write a path that does not already hold a file", async () => {
    await assert.rejects(() => fileOps.write("never-written.md", "x"), /no file exists/);
  });

  it("reads an existing document", async () => {
    assert.equal(await fileOps.read("notes.md"), "# notes\n");
  });

  it("refuses to read a directory named like a document", async () => {
    await assert.rejects(() => fileOps.read("docs-dir.md"), /no file exists/);
  });
});

// A save shares its files with the plugins' FileOps, whose conditional write must not be overtaken by one.
describe("makeByPathFileOps — the directory's lock", () => {
  async function folderWith(name: string, content: string): Promise<string> {
    const folder = path.join(workspaceDir, name);
    await mkdir(folder);
    await writeFile(path.join(folder, "a.md"), content, "utf-8");
    return folder;
  }

  it("makes a save wait for it, by name and through a folder link", async () => {
    const folder = await folderWith("held", "start");
    const file = path.join(folder, "a.md");
    symlinkSync(folder, path.join(workspaceDir, "held-link"), "junction");
    const saveWhileHeld = async (value: string, stored: string): Promise<void> => {
      const outcome = await startWhileHeld(
        folder,
        () => fileOps.write(value, `through ${value}`),
        () => assert.equal(readFileSync(file, "utf-8"), stored),
      );
      assert.equal(outcome.status, "fulfilled");
      assert.equal(await readFile(file, "utf-8"), `through ${value}`);
    };
    await saveWhileHeld("held/a.md", "start");
    await saveWhileHeld(file, "through held/a.md");
    await saveWhileHeld("held-link/a.md", `through ${file}`);
  });

  it("does not bring back a document deleted during the wait", async () => {
    const folder = await folderWith("deleted", "start");
    const file = path.join(folder, "a.md");
    const outcome = await startWhileHeld(
      folder,
      () => fileOps.write("deleted/a.md", "new"),
      () => rmSync(file),
    );
    assert.ok(outcome.status === "rejected" && /no file exists/.test(String(outcome.reason)));
    assert.equal(existsSync(file), false);
  });

  it("refuses a save whose path leads to another folder after the wait", async () => {
    const first = await folderWith("first", "one");
    const second = await folderWith("second", "two");
    const alias = path.join(workspaceDir, "moving");
    symlinkSync(first, alias, "junction");
    const outcome = await startWhileHeld(
      first,
      () => fileOps.write("moving/a.md", "new"),
      () => {
        rmSync(alias);
        symlinkSync(second, alias, "junction");
      },
    );
    assert.equal(outcome.status, "rejected");
    assert.equal(await readFile(path.join(first, "a.md"), "utf-8"), "one");
    assert.equal(await readFile(path.join(second, "a.md"), "utf-8"), "two");
  });
});

// What a path is called says nothing about the file it leads to.
describe("makeByPathFileOps — the resolved file", () => {
  const SECRET = "dummy-secret";

  async function hostFile(...segments: string[]): Promise<string> {
    const file = path.join(tmpRoot, ...segments);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, SECRET, "utf-8");
    return file;
  }

  async function assertRefused(value: string, file: string): Promise<void> {
    await assert.rejects(() => fileOps.read(value), /no file exists/);
    await assert.rejects(() => fileOps.readBytes(value), /no file exists/);
    await assert.rejects(() => fileOps.stat(value), /no file exists/);
    await assert.rejects(() => fileOps.write(value, "x"), /no file exists/);
    assert.equal(await fileOps.exists(value), false);
    assert.equal(await readFile(file, "utf-8"), SECRET);
  }

  it("needs the extension on the target, not only on the link", async () => {
    const target = await hostFile("elsewhere", "notes.txt");
    await symlink(target, path.join(workspaceDir, "renamed.md"));
    await assertRefused("renamed.md", target);
  });

  it("still follows a link to a document outside the workspace, and keeps the link", async () => {
    const target = await hostFile("elsewhere", "design.MD");
    await symlink(target, path.join(workspaceDir, "design.md"));
    assert.equal(await fileOps.read("design.md"), SECRET);
    await fileOps.write("design.md", "edited");
    assert.equal(await readFile(target, "utf-8"), "edited");
    assert.equal((await lstat(path.join(workspaceDir, "design.md"))).isSymbolicLink(), true);
  });

  [
    [".claude", "CLAUDE.md"],
    [".claude", "skills", "x", "SKILL.md"],
    [".ssh", "notes.md"],
    [".mulmoclaude", "notes.md"],
  ].forEach((segments) => {
    const name = segments.join("/");
    it(`refuses ~/${name}, by name and through a link`, async () => {
      const target = await hostFile(...segments);
      const linkName = `link-${segments.join("-")}`;
      await symlink(target, path.join(workspaceDir, linkName));
      await assertRefused(target, target);
      await assertRefused(linkName, target);
    });
  });

  it("refuses a file reached through a linked folder", async () => {
    const target = await hostFile(".aws", "inside.md");
    await symlink(path.dirname(target), path.join(workspaceDir, "cloud"), "dir");
    await assertRefused("cloud/inside.md", target);
  });

  it("refuses a second hard link to the host's Claude instructions", async () => {
    const target = await hostFile(".claude", "CLAUDE.md");
    await link(target, path.join(workspaceDir, "hard.md"));
    await assertRefused("hard.md", target);
  });
});
