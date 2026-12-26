// Which login a server started with a given CLAUDE_CONFIG_DIR ends up with (#3876), run in a
// fresh process because the config dir and the credential store are fixed at module load.
// `security` is a stub on PATH and HOME is a temp dir, so no real login is ever read.

import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ONE_HOUR_MS } from "../../server/utils/time.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const TSX_LOADER_URL = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
const CREDENTIALS_URL = pathToFileURL(join(repoRoot, "packages", "mulmoclaude", "server", "system", "credentials.ts")).href;
const SANDBOX_LOGIN = join(repoRoot, "scripts", "sandbox-login.ts");

const DEFAULT_ITEM = "Claude Code-credentials";

const SECURITY_STUB = `#!/bin/sh
while [ $# -gt 0 ]; do
  if [ "$1" = "-s" ]; then item="$FAKE_KEYCHAIN/$2"; fi
  if [ "$1" = "-a" ]; then byaccount=1; fi
  shift
done
if [ -e "$item.locked" ]; then exit 36; fi
if [ -n "$byaccount" ] && [ -e "$item.account" ]; then exec cat "$item.account"; fi
if [ -e "$item" ]; then exec cat "$item"; fi
exit 44
`;

// The stub answers like `security`: 44 for no such item, 36 when the Keychain is locked.
// `<item>.account` is what a lookup that also names the OS account finds.
const PRINT_SANDBOX_TOKEN = `
  Object.defineProperty(process, "platform", { value: "darwin" });
  const { readSandboxLogin } = await import(${JSON.stringify(CREDENTIALS_URL)});
  process.stdout.write("TOKEN=" + String((await readSandboxLogin())?.accessToken ?? null));
`;

const FAIL_USER_INFO = `
  const os = await import("node:os");
  os.default.userInfo = () => { throw new Error("no such user"); };
  (await import("node:module")).syncBuiltinESMExports();
`;

const login = (accessToken: string): string =>
  JSON.stringify({ claudeAiOauth: { accessToken, refreshToken: `${accessToken}-refresh`, expiresAt: Date.now() + ONE_HOUR_MS } });

const profileItem = (configDir: string): string => `Claude Code-credentials-${createHash("sha256").update(configDir).digest("hex").slice(0, 8)}`;

describe("the login of the Claude profile in use", { skip: process.platform === "win32" && "the `security` stub is a shell script" }, () => {
  const root = mkdtempSync(join(tmpdir(), "claude-profile-login-"));
  const bin = join(root, "bin");
  const home = join(root, "home");
  const keychain = join(root, "keychain");
  const launchDir = join(root, "launch");
  const defaultDir = join(home, ".claude");

  const addItem = (service: string, blob: string): void => writeFileSync(join(keychain, service), blob);
  const addFile = (configDir: string, blob: string): void => {
    mkdirSync(configDir, { recursive: true });
    writeFileSync(join(configDir, ".credentials.json"), blob);
  };
  const childEnv = (configDir?: string): Record<string, string | undefined> => {
    const inherited: Record<string, string | undefined> = {
      ...process.env,
      HOME: home,
      PATH: [bin, process.env.PATH].join(delimiter),
      FAKE_KEYCHAIN: keychain,
    };
    delete inherited.CLAUDE_CONFIG_DIR;
    return configDir === undefined ? inherited : { ...inherited, CLAUDE_CONFIG_DIR: configDir };
  };
  const sandboxToken = (configDir?: string, setup = ""): string | undefined =>
    execFileSync(process.execPath, ["--import", TSX_LOADER_URL, "--input-type=module", "-e", setup + PRINT_SANDBOX_TOKEN], {
      cwd: launchDir,
      env: childEnv(configDir),
      encoding: "utf-8",
    })
      .split("TOKEN=")
      .at(-1);

  before(() => {
    [bin, home, keychain, launchDir].forEach((dir) => mkdirSync(dir));
    writeFileSync(join(bin, "security"), SECURITY_STUB, { mode: 0o755 });
    addItem(DEFAULT_ITEM, login("default-login"));
  });
  after(() => rmSync(root, { recursive: true, force: true }));

  it("is the default one when CLAUDE_CONFIG_DIR is unset or names the default dir", () => {
    assert.equal(sandboxToken(), "default-login");
    assert.equal(sandboxToken(defaultDir), "default-login");
  });

  it("is the other profile's own one", () => {
    const workDir = join(root, "work");
    addItem(profileItem(workDir), login("work-login"));
    assert.equal(sandboxToken(workDir), "work-login");
  });

  it("is none for a profile that never logged in, even with the default login copied into its file", () => {
    const newDir = join(root, "new");
    assert.equal(sandboxToken(newDir), "null");
    addFile(newDir, login("default-login"));
    assert.equal(sandboxToken(newDir), "null");
  });

  it("is the one named by the config dir exactly as written", () => {
    const paddedDir = `${join(root, "padded")} `;
    addItem(profileItem(paddedDir), login("padded-login"));
    addItem(profileItem(paddedDir.trim()), login("trimmed-login"));
    assert.equal(sandboxToken(paddedDir), "padded-login");
  });

  // The default profile can hold its login in either item, the hashed one when its dir is set explicitly.
  [DEFAULT_ITEM, profileItem(defaultDir)].forEach((item, index) => {
    it(`is none when its file copies what either lookup of the default profile's item finds (${item})`, () => {
      const copyDir = join(root, `copy-${index}`);
      addFile(copyDir, login("copied-login"));
      assert.equal(sandboxToken(copyDir), "copied-login");
      addItem(item, login("copied-login"));
      addItem(`${item}.account`, login("other-login"));
      assert.equal(sandboxToken(copyDir), "null");
      addItem(item, login("other-login"));
      addItem(`${item}.account`, login("copied-login"));
      assert.equal(sandboxToken(copyDir), "null");
      [item, `${item}.account`].forEach((name) => rmSync(join(keychain, name)));
      addItem(DEFAULT_ITEM, login("default-login"));
    });

    it(`is never an unchecked file: with the default profile's item locked, only the profile's own item counts (${item})`, () => {
      const lockedDir = join(root, `locked-${index}`);
      addFile(lockedDir, login("unchecked-login"));
      assert.equal(sandboxToken(lockedDir), "unchecked-login");
      addItem(`${item}.locked`, "");
      assert.equal(sandboxToken(lockedDir), "null");
      addItem(profileItem(lockedDir), login("own-item-login"));
      assert.equal(sandboxToken(lockedDir), "own-item-login");
      rmSync(join(keychain, `${item}.locked`));
    });
  });

  it("is none when its file copies the default profile's file", () => {
    const copyDir = join(root, "copy-of-file");
    addFile(copyDir, login("copied-login"));
    addFile(defaultDir, login("copied-login"));
    assert.equal(sandboxToken(copyDir), "null");
    rmSync(defaultDir, { recursive: true });
  });

  it("is never an unchecked file: not when the OS account or the default file cannot be read either", () => {
    const uncheckedDir = join(root, "unchecked");
    addFile(uncheckedDir, login("unchecked-login"));
    assert.equal(sandboxToken(uncheckedDir), "unchecked-login");
    assert.equal(sandboxToken(uncheckedDir, FAIL_USER_INFO), "null");
    addItem(profileItem(uncheckedDir), login("own-item-login"));
    assert.equal(sandboxToken(uncheckedDir, FAIL_USER_INFO), "own-item-login");
    rmSync(join(keychain, profileItem(uncheckedDir)));

    mkdirSync(join(defaultDir, ".credentials.json"), { recursive: true });
    assert.equal(sandboxToken(uncheckedDir), "null");
    rmSync(defaultDir, { recursive: true });
  });

  it("is the profile's own credentials file when only that holds it", () => {
    const fileOnlyDir = join(root, "file-only");
    addFile(fileOnlyDir, login("file-login"));
    assert.equal(sandboxToken(fileOnlyDir), "file-login");
  });

  it("is what sandbox:login exports, into that profile's dir, with the dir set only in .env", () => {
    const envDir = join(root, "from-env-file");
    addItem(profileItem(envDir), login("env-file-login"));
    writeFileSync(join(launchDir, ".env"), `CLAUDE_CONFIG_DIR=${envDir}\n`);
    const run = spawnSync(process.execPath, ["--import", TSX_LOADER_URL, SANDBOX_LOGIN], { cwd: launchDir, env: childEnv(), encoding: "utf-8" });
    rmSync(join(launchDir, ".env"));
    assert.equal(run.status, 0, run.stderr);
    assert.match(readFileSync(join(envDir, ".credentials.json"), "utf-8"), /env-file-login/);
    assert.equal(existsSync(join(defaultDir, ".credentials.json")), false);
  });
});
