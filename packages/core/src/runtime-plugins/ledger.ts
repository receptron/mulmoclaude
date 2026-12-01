// The runtime-plugin install ledger (`plugins/plugins.json` in the workspace). Shared by every host
// that reads the same workspace, so they agree on which entries count.
import { hasStringProp } from "@mulmoclaude/common";

export interface LedgerEntry {
  /** npm package name, e.g. `@gui-chat-plugin/weather`. */
  name: string;
  /** Semver string from the tgz's `package.json`, e.g. `0.1.0`. */
  version: string;
  /** Basename of the tgz inside `plugins/`. Joined with the plugins
   *  root to read. */
  tgz: string;
  /** ISO 8601 timestamp of the install. */
  installedAt: string;
  /** Where it was installed from — `npm:<name>@<version>`, `github:<owner>/<repo>#<tag>` or `file:<absolute path>`.
   *  Optional: entries written by hand or by an older host have none. */
  source?: string;
}

// `source` is optional, but when present it must be a string, so the type above tells the truth.
// No ledger written before the field existed carries one, so this rejects nothing that used to load.
const hasValidSource = (value: Record<string, unknown>): boolean => !Object.hasOwn(value, "source") || typeof value.source === "string";

export const isLedgerEntry = (value: unknown): value is LedgerEntry =>
  hasStringProp(value, "name") &&
  hasStringProp(value, "version") &&
  hasStringProp(value, "tgz") &&
  hasStringProp(value, "installedAt") &&
  hasValidSource(value);

/** The well-formed entries of a parsed ledger; anything that is not an array reads as empty. */
export const parseLedger = (raw: unknown): LedgerEntry[] => {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isLedgerEntry);
};
