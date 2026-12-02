// Entry point for `@mulmoclaude/core/runtime-plugins` (server-only): the runtime-plugin ledger and
// the loader every host reading the same workspace shares, so a plugin installed through one host
// loads the same way in the other.
export { isLedgerEntry, parseLedger, type LedgerEntry } from "./ledger.js";
export { resolveEntrySpecifier, toPackageJson, type PackageJson } from "./packageJson.js";
export { EXTRACT_MARKER, extractTgz, isCacheValid } from "./extract.js";
export {
  ensureInsideBase,
  loadPluginFromCacheDir,
  prepareLedgerEntry,
  resolveExecute,
  type LoadDeps,
  type RuntimePlugin,
  type RuntimePluginLogger,
  type RuntimePluginRoots,
} from "./load.js";
export {
  installedFileName,
  isExactVersion,
  isNpmPackageName,
  isNpmVersionSpec,
  packageFileName,
  parseInstallSource,
  sourceLabel,
  type InstallSource,
  type ParsedInstallSource,
} from "./installSource.js";
export { readLedgerForWrite, withLedgerEntry, withoutLedgerEntry, writeLedger, type ReadLedgerResult } from "./ledgerWrite.js";
export { LEDGER_LOCK_WAIT_MS, LedgerBusyError, ledgerLockPath, STALE_LEDGER_LOCK_MS, withLedgerLock, type LedgerLockDeps } from "./ledgerLock.js";
export { DownloadError, downloadBytes, downloadJson, matchesIntegrity, type DownloadLimits, type FetchFn } from "./download.js";
export {
  GITHUB_API,
  NPM_REGISTRY,
  fetchPackage,
  resolveGithubAsset,
  resolveNpmRelease,
  verifyGithubBytes,
  verifyNpmBytes,
  type FetchDeps,
  type FetchedPackage,
  type GithubAsset,
  type NpmRelease,
  type Resolved,
} from "./fetchPackage.js";
export { linkLeadingOut, resolvesInside } from "./containment.js";
export { inspectPackage, type Inspected, type InspectedPackage } from "./inspect.js";
export {
  installRuntimePlugin,
  uninstallRuntimePlugin,
  type InstallDeps,
  type InstallPlan,
  type InstallResult,
  type RuntimePluginInstallPaths,
  type UninstallResult,
} from "./install.js";
