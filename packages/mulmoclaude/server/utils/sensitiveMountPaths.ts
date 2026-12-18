// Host paths that must never be bind-mounted into the sandbox.
//
// This started as private constants inside `reference-dirs.ts`, where the only
// user-chosen mount was a reference directory. Plugin trees registered with
// `claude plugin marketplace add <local path>` are a second one (#3198), and two
// copies of a security blocklist is how they drift — the second one acquires the
// entry the first one already has, six months late.
//
// `home` and `platform` are parameters so a test can exercise the Windows rule
// from a POSIX runner and the `$HOME` rule without depending on the developer's
// own home directory.

import path from "node:path";
import { homedir } from "node:os";
import { claudeLoginFiles } from "./claudeConfigPath.js";
import { loginFileSpellings } from "./hostPathSpellings.js";

/** Home-relative directories that must never be mounted. */
// `.mulmoclaude` holds the owner's secrets, client tokens and the browser pairing key.
export const HOME_RELATIVE_BLOCKED = [".ssh", ".aws", ".gnupg", ".config/gh", ".kube", ".docker", ".mulmoclaude"];

/** Absolute system paths that must never be mounted, POSIX spelling. */
const POSIX_SYSTEM_BLOCKED = ["/etc", "/root", "/var", "/proc", "/sys", "/boot", "/private/etc", "/private/var", "/System", "/Library"];

/** The Windows equivalents, read from the environment rather than hardcoded:
 *  the system drive is not always `C:`, and a hardcoded letter would silently
 *  block nothing on a machine that boots from another one. Entries the OS
 *  doesn't set are simply absent. */
function windowsSystemBlocked(): string[] {
  const candidates = [process.env.SystemRoot, process.env.windir, process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.ProgramData];
  return candidates.filter((value): value is string => typeof value === "string" && value.length > 0).map((value) => path.win32.resolve(value));
}

/** The platform's rules, resolved once.
 *
 *  `paths` is `path.win32` or `path.posix` rather than the ambient `path`,
 *  because `resolve` / `join` / `sep` are all host-bound: with the ambient one a
 *  `platform: "win32"` argument changes the case folding and nothing else, so
 *  the Windows rule could not be asserted from a POSIX runner at all — which is
 *  the discipline `toPosixRelPath` established here, for the same reason.
 *
 *  Windows and macOS filesystems are case-insensitive by default, so `c:\windows`
 *  and `C:\Windows`, or `~/.SSH` and `~/.ssh`, name one directory and comparing
 *  them verbatim would let the other spelling walk past the blocklist. On a
 *  case-sensitive macOS volume this blocks a little more than it must. The POSIX
 *  system list is dead weight on Windows — `win32.resolve("/etc")` yields
 *  `<drive>:\etc`, which matches no entry — so each platform carries only its own
 *  vocabulary. */
function comparisonRules(platform: typeof process.platform): { paths: typeof path.posix; key: (value: string) => string; systemBlocked: string[] } {
  const foldCase = (value: string): string => value.toLowerCase();
  if (platform === "win32") return { paths: path.win32, key: foldCase, systemBlocked: windowsSystemBlocked() };
  return { paths: path.posix, key: platform === "darwin" ? foldCase : (value) => value, systemBlocked: POSIX_SYSTEM_BLOCKED };
}

export interface SensitivePathOptions {
  /** Defaults to the real home. Injected by tests. */
  home?: string | undefined;
  /** Defaults to the host platform. Injected by tests. */
  platform?: typeof process.platform | undefined;
  /** Test seam, and the reason it exists is worth stating: on macOS
   *  `os.tmpdir()` resolves under `/var`, which this list blocks — correctly, but
   *  it means a test cannot build a fixture in a temp directory and have it
   *  accepted. Without a seam the only way out is to write under `$HOME`, which
   *  is what stops a sandboxed reviewer running such a file at all (#3196).
   *  Production passes nothing and gets the real list. */
  systemBlocked?: readonly string[] | undefined;
  /** Where the host's Claude login files are, under every spelling. Defaults to
   *  the real ones, as configured and as resolved. Injected by tests. */
  claudeLogin?: readonly string[] | undefined;
}

// The only part that reads the filesystem: a mount binds where a link leads, not its spelling.
const realClaudeLogins = (): string[] => claudeLoginFiles().flatMap(loginFileSpellings);

/**
 * Whether bind-mounting `absPath` into the sandbox would expose something it
 * must never see: the filesystem root, `$HOME` itself (which transitively
 * carries `.ssh` and the rest), a known credential directory, a system
 * directory, or a directory holding one of the host's Claude logins (#3865).
 *
 * THE COMPARISON IS LEXICAL — only the login files are resolved on disk, never
 * `absPath`, so it cannot see through a symlink. Docker binds the symlink's TARGET (measured against the
 * daemon: `-v <link>:/x:ro` exposes the target's contents), so a caller that
 * mounts a path the user supplied MUST resolve it to its real location first
 * and ask about THAT, then bind the resolved path. Asking about the spelling
 * and binding the spelling is how `~/dev/mp -> ~/.ssh` walks straight in.
 */
export function isSensitiveMountPath(absPath: string, options: SensitivePathOptions = {}): boolean {
  const { paths, key, systemBlocked: defaultBlocked } = comparisonRules(options.platform ?? process.platform);
  const systemBlocked = options.systemBlocked ?? defaultBlocked;
  const home = options.home ?? homedir();
  const normalized = paths.resolve(absPath);
  const target = key(normalized);

  // The trailing separator is what keeps `/etc-backup` out of `/etc`'s subtree.
  const isAtOrUnder = (blockedDir: string): boolean => target === key(blockedDir) || target.startsWith(key(blockedDir) + paths.sep);

  if (normalized === paths.parse(normalized).root) return true;
  if (target === key(home)) return true;
  if (HOME_RELATIVE_BLOCKED.some((blocked) => isAtOrUnder(paths.join(home, blocked)))) return true;
  const holdsLogin = (login: string): boolean => {
    const loginKey = key(paths.resolve(login));
    return loginKey === target || loginKey.startsWith(target + paths.sep);
  };
  if ((options.claudeLogin ?? realClaudeLogins()).some(holdsLogin)) return true;
  return systemBlocked.some((blocked) => isAtOrUnder(blocked));
}
