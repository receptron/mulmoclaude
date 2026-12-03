// The wire between the top bar's status indicator and `GET /api/preflight` (#1037 A-6): what is not
// set up yet, and how badly. The server decides; the page only shows.
import { isRecord } from "../utils/types.js";

export const PREFLIGHT_CHECK_IDS = ["workspace", "mcp", "gemini"] as const;
export type PreflightCheckId = (typeof PREFLIGHT_CHECK_IDS)[number];

/** `error`: something will not work; `warn`: an optional part is not set up; `ok`: nothing to do. */
export const PREFLIGHT_LEVELS = ["ok", "warn", "error"] as const;
export type PreflightLevel = (typeof PREFLIGHT_LEVELS)[number];

export interface PreflightCheck {
  id: PreflightCheckId;
  level: PreflightLevel;
  /** What the check names: the MCP servers left out, for instance. */
  items: string[];
}

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T => typeof value === "string" && values.some((known) => known === value);

export const isPreflightCheck = (value: unknown): value is PreflightCheck =>
  isRecord(value) &&
  isOneOf(PREFLIGHT_CHECK_IDS, value.id) &&
  isOneOf(PREFLIGHT_LEVELS, value.level) &&
  Array.isArray(value.items) &&
  value.items.every((item) => typeof item === "string");

const RANK: Record<PreflightLevel, number> = { ok: 0, warn: 1, error: 2 };

/** The most serious level among the checks; `ok` when there are none. */
export const worstPreflightLevel = (checks: readonly PreflightCheck[]): PreflightLevel =>
  checks.reduce<PreflightLevel>((worst, check) => (RANK[check.level] > RANK[worst] ? check.level : worst), "ok");
