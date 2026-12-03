// The wire between Settings → Installed plugins and server/api/routes/runtime-plugin-install.ts
// (#3703): the shapes both sides decide from. MulmoTerminal serves the same shapes on the same paths.
import { isRecord } from "../utils/types.js";

/** The bundled skill that builds a plugin with the user (#3729), started from this tab. */
export const PLUGIN_CREATE_SKILL = "mc-mulmoclaude-plugin-create";

/** One ledger entry, with the tool it offers when that entry is what the server loaded at start —
 *  null when it did not load, or when it was installed or changed since. */
export interface InstalledPluginRow {
  name: string;
  version: string;
  source: string | null;
  installedAt: string;
  toolName: string | null;
}

export interface InstalledPluginList {
  ledgerPath: string;
  plugins: InstalledPluginRow[];
}

/** The installed entry a plan would replace — every field of it, so it can be told apart from any other. */
export interface ReplacedEntryView {
  version: string;
  source: string | null;
  tgz: string;
  installedAt: string;
}

/** What an install would do, shown before the user says yes. Install sends the WHOLE plan back and is
 *  refused unless the plan computed then is equal in every field: new bytes, another tab's change, or
 *  another source label in between must not slip through. */
export interface InstallPlanView {
  name: string;
  version: string;
  source: string;
  tgz: string;
  replaces: ReplacedEntryView | null;
}

const isStringOrNull = (value: unknown): value is string | null => value === null || typeof value === "string";

export const isInstalledPluginRow = (value: unknown): value is InstalledPluginRow =>
  isRecord(value) &&
  typeof value.name === "string" &&
  typeof value.version === "string" &&
  isStringOrNull(value.source) &&
  typeof value.installedAt === "string" &&
  isStringOrNull(value.toolName);

const isReplaced = (value: unknown): value is InstallPlanView["replaces"] =>
  value === null ||
  (isRecord(value) &&
    typeof value.version === "string" &&
    isStringOrNull(value.source) &&
    typeof value.tgz === "string" &&
    typeof value.installedAt === "string");

export const isInstallPlanView = (value: unknown): value is InstallPlanView =>
  isRecord(value) &&
  typeof value.name === "string" &&
  typeof value.version === "string" &&
  typeof value.source === "string" &&
  typeof value.tgz === "string" &&
  isReplaced(value.replaces);

const sameReplaced = (left: ReplacedEntryView | null, right: ReplacedEntryView | null): boolean =>
  left === null || right === null
    ? left === right
    : left.version === right.version && left.source === right.source && left.tgz === right.tgz && left.installedAt === right.installedAt;

/** Every field equal. Named field by field, so a field added to the type without being added here is a
 *  mismatch the spec catches rather than one that silently compares equal. */
export const samePlanView = (left: InstallPlanView, right: InstallPlanView): boolean =>
  left.name === right.name &&
  left.version === right.version &&
  left.source === right.source &&
  left.tgz === right.tgz &&
  sameReplaced(left.replaces, right.replaces);
