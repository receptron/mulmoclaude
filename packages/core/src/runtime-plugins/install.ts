// Installing a runtime plugin into the workspace ledger, the same way in every host: parse what the
// user typed, fetch the package file, read what it says it is, let the host ask the user, then put
// the file in `plugins/` and the entry in the ledger. Nothing here runs the plugin's code — the host
// loads it at its next start, which is where a tool-name collision is refused, as it is today.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { writeFileAtomic } from "../files/atomic.js";
import { DownloadError } from "./download.js";
import { fetchPackage, type FetchDeps } from "./fetchPackage.js";
import { inspectPackage } from "./inspect.js";
import { installedFileName, isExactVersion, isNpmPackageName, parseInstallSource, sourceLabel, type InstallSource } from "./installSource.js";
import { parseLedger, type LedgerEntry } from "./ledger.js";
import { LedgerBusyError, withLedgerLock } from "./ledgerLock.js";
import { readLedgerForWrite, withLedgerEntry, withoutLedgerEntry, writeLedger } from "./ledgerWrite.js";

export interface RuntimePluginInstallPaths {
  pluginsDir: string;
  ledgerPath: string;
  /** Where packages are unpacked for loading; `<pluginsDir>/.cache` when absent, the hosts' layout.
   *  Install no longer touches it: each package file unpacks to a folder of its own (`prepareLedgerEntry`). */
  cacheDir?: string;
}

/** What is about to be installed, for the host to show before it asks. */
export interface InstallPlan {
  name: string;
  version: string;
  source: string;
  tgz: string;
  /** The entry of the same name this install replaces, when one is installed. */
  replaces: LedgerEntry | null;
}

export interface InstallDeps extends FetchDeps {
  paths: RuntimePluginInstallPaths;
  /** The host's question to the user; false stops the install before anything is written. */
  confirm: (plan: InstallPlan) => Promise<boolean>;
  now?: () => Date;
}

export type InstallResult =
  { status: "installed"; entry: LedgerEntry; replaced: LedgerEntry | null } | { status: "cancelled"; plan: InstallPlan } | { status: "failed"; error: string };

class InstallError extends Error {}

function checkIdentity(source: InstallSource, resolved: string, name: string, version: string): void {
  if (!isNpmPackageName(name)) throw new InstallError(`the package's name ${JSON.stringify(name)} is not an npm package name`);
  if (!isExactVersion(version)) throw new InstallError(`the package's version ${JSON.stringify(version)} is not an exact version`);
  if (source.kind !== "npm") return;
  if (name !== source.name) throw new InstallError(`asked for ${source.name}, but the package is ${name}`);
  if (version !== resolved) throw new InstallError(`asked for ${source.name}@${resolved}, but the package is version ${version}`);
}

async function preparePlan(source: InstallSource, deps: InstallDeps): Promise<{ plan: InstallPlan; bytes: Buffer }> {
  await mkdir(deps.paths.pluginsDir, { recursive: true });
  const ledger = await readLedgerForWrite(deps.paths.ledgerPath);
  if (!ledger.ok) throw new InstallError(ledger.error);
  const fetched = await fetchPackage(source, deps);
  const inspection = await inspectPackage(fetched.bytes, deps.paths.pluginsDir);
  if (!inspection.ok) throw new InstallError(inspection.error);
  const inspected = inspection.value;
  checkIdentity(source, fetched.resolved, inspected.name, inspected.version);
  const replaces = parseLedger(ledger.raw).find((entry) => entry.name === inspected.name) ?? null;
  const tgz = installedFileName(inspected.name, inspected.version, createHash("sha256").update(fetched.bytes).digest("hex"));
  const plan = { name: inspected.name, version: inspected.version, source: sourceLabel(source, fetched.resolved), tgz, replaces };
  return { plan, bytes: fetched.bytes };
}

async function writePackageFile(plan: InstallPlan, bytes: Buffer, pluginsDir: string): Promise<{ tgzPath: string; fileWasThere: boolean }> {
  const tgzPath = path.join(pluginsDir, plan.tgz);
  const fileWasThere = existsSync(tgzPath);
  // The name carries a short hash, so another file under it is a collision, not this package: it may
  // be what an existing entry points at, and it is never replaced.
  if (fileWasThere && !(await readFile(tgzPath)).equals(bytes)) throw new InstallError(`${plan.tgz} already exists with different bytes; not overwritten`);
  if (!fileWasThere) await writeFileAtomic(tgzPath, bytes);
  return { tgzPath, fileWasThere };
}

const sameEntry = (left: LedgerEntry | null, right: LedgerEntry | null): boolean =>
  left === null || right === null
    ? left === right
    : left.version === right.version && left.tgz === right.tgz && left.installedAt === right.installedAt && (left.source ?? null) === (right.source ?? null);

/** The ledger as it is now, under the lock, refused when the entry this install replaces is no longer
 *  the one the plan showed: another writer installed or removed it while this one downloaded. */
async function currentLedger(plan: InstallPlan, deps: InstallDeps): Promise<unknown[]> {
  const ledger = await readLedgerForWrite(deps.paths.ledgerPath);
  if (!ledger.ok) throw new InstallError(ledger.error);
  const current = parseLedger(ledger.raw).find((entry) => entry.name === plan.name) ?? null;
  if (!sameEntry(current, plan.replaces)) throw new InstallError(`${plan.name} changed in the ledger while this install ran; check it again`);
  return ledger.raw;
}

// Under the ledger lock, from a fresh read: the ledger read for the plan is minutes old after a
// download, and writing it back would undo whatever another writer did in between.
async function commit(plan: InstallPlan, bytes: Buffer, deps: InstallDeps): Promise<LedgerEntry> {
  return withLedgerLock(deps.paths.ledgerPath, () => commitLocked(plan, bytes, deps));
}

async function commitLocked(plan: InstallPlan, bytes: Buffer, deps: InstallDeps): Promise<LedgerEntry> {
  const raw = await currentLedger(plan, deps);
  const { tgzPath, fileWasThere } = await writePackageFile(plan, bytes, deps.paths.pluginsDir);
  const installedAt = (deps.now ?? (() => new Date()))().toISOString();
  const entry: LedgerEntry = { name: plan.name, version: plan.version, tgz: plan.tgz, installedAt, source: plan.source };
  try {
    await writeLedger(deps.paths.ledgerPath, withLedgerEntry(raw, entry));
  } catch (err) {
    // The ledger still names what it named — and its own file, never overwritten, unpacks again on
    // the next start; a new file nothing points at is taken back out.
    if (!fileWasThere) await rm(tgzPath, { force: true });
    throw err;
  }
  return entry;
}

const failure = (err: unknown, action: string): { status: "failed"; error: string } => {
  if (err instanceof InstallError || err instanceof DownloadError || err instanceof LedgerBusyError) return { status: "failed", error: err.message };
  return { status: "failed", error: `${action} failed: ${err instanceof Error ? err.message : String(err)}` };
};

/** Install what `input` names (`<npm name>[@<version or dist-tag>]`, `github:<owner>/<repo>[#<tag>]`, or `file:<absolute path>.tgz`). */
export async function installRuntimePlugin(input: unknown, deps: InstallDeps): Promise<InstallResult> {
  const parsed = parseInstallSource(input);
  if (!parsed.ok) return { status: "failed", error: parsed.error };
  try {
    const { plan, bytes } = await preparePlan(parsed.source, deps);
    if (!(await deps.confirm(plan))) return { status: "cancelled", plan };
    const entry = await commit(plan, bytes, deps);
    return { status: "installed", entry, replaced: plan.replaces };
  } catch (err) {
    return failure(err, "install");
  }
}

/** `entry` is null when what was removed was an entry the ledger parser does not accept. */
export type UninstallResult = { status: "removed"; entry: LedgerEntry | null } | { status: "not-installed" } | { status: "failed"; error: string };

/** Take `name` out of the ledger. Its package file, unpacked copy and data folders are left in place. */
export async function uninstallRuntimePlugin(name: string, paths: RuntimePluginInstallPaths): Promise<UninstallResult> {
  try {
    return await withLedgerLock(paths.ledgerPath, () => removeFromLedger(name, paths));
  } catch (err) {
    return failure(err, "uninstall");
  }
}

async function removeFromLedger(name: string, paths: RuntimePluginInstallPaths): Promise<UninstallResult> {
  const ledger = await readLedgerForWrite(paths.ledgerPath);
  if (!ledger.ok) return { status: "failed", error: ledger.error };
  const entry = parseLedger(ledger.raw).find((candidate) => candidate.name === name) ?? null;
  const remaining = withoutLedgerEntry(ledger.raw, name);
  if (remaining.length === ledger.raw.length) return { status: "not-installed" };
  try {
    await writeLedger(paths.ledgerPath, remaining);
  } catch (err) {
    return failure(err, "uninstall");
  }
  return { status: "removed", entry };
}
