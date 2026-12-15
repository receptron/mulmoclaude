// What a SKILL.md says about running on a schedule: `schedule:`, `roleId:`
// and `agent:`. Pure, and shared by every host so the frontmatter means the
// same thing wherever the skill is picked up.

import { parseFrontmatter } from "@mulmoclaude/markdown-utils/markdown/frontmatter";
import { SCHEDULE_TYPES } from "@receptron/task-scheduler";
import { boundedJson } from "./bounded-json.js";
import type { TaskSchedule } from "./schedule-window.js";
import { ONE_HOUR_MS, ONE_MINUTE_MS, ONE_SECOND_MS } from "./time-units.js";

const INTERVAL_UNIT_MS: Readonly<Record<string, number>> = { s: ONE_SECOND_MS, m: ONE_MINUTE_MS, h: ONE_HOUR_MS };
const MAX_HOUR = 23;
const MAX_MINUTE = 59;
// A floor against an accidental runaway schedule.
const MIN_INTERVAL_MS = 10 * ONE_SECOND_MS;

/** The agents a scheduled skill may name. Each must be able to run a skill and
 *  report the end of its turn, or the run's outcome cannot be recorded. */
export const SKILL_AGENTS = ["claude", "codex", "antigravity"] as const;
export type SkillAgent = (typeof SKILL_AGENTS)[number];
export const DEFAULT_SKILL_AGENT: SkillAgent = "claude";

export function isSkillAgent(value: string): value is SkillAgent {
  return SKILL_AGENTS.some((agent) => agent === value);
}

/** `daily HH:MM` or `interval N{s,m,h}`; null for anything else. */
export function parseSkillSchedule(raw: string): TaskSchedule | null {
  const trimmed = raw.trim();
  return parseDaily(trimmed) ?? parseInterval(trimmed);
}

function parseDaily(trimmed: string): TaskSchedule | null {
  const dailyMatch = /^daily\s+(\d{2}):(\d{2})$/.exec(trimmed);
  if (!dailyMatch) return null;
  const [, hours, minutes] = dailyMatch;
  if (hours === undefined || minutes === undefined) return null;
  if (Number(hours) > MAX_HOUR || Number(minutes) > MAX_MINUTE) return null;
  return { type: SCHEDULE_TYPES.daily, time: `${hours}:${minutes}` };
}

function parseInterval(trimmed: string): TaskSchedule | null {
  const intervalMatch = /^interval\s+(\d+)([smh])$/.exec(trimmed);
  if (!intervalMatch) return null;
  const [, valueRaw, unit] = intervalMatch;
  if (valueRaw === undefined || unit === undefined) return null;
  const unitMs = INTERVAL_UNIT_MS[unit];
  if (!unitMs) return null;
  const intervalMs = Number(valueRaw) * unitMs;
  // Too many digits multiply to Infinity, a schedule that never fires.
  if (!Number.isFinite(intervalMs) || intervalMs < MIN_INTERVAL_MS) return null;
  return { type: SCHEDULE_TYPES.interval, intervalMs };
}

/** A frontmatter value as a string: absent is null, a bare key (YAML null) is
 *  "", and a number or a structure is null. */
export function frontmatterString(meta: Record<string, unknown>, key: string): string | null {
  if (!(key in meta)) return null;
  const value = meta[key];
  if (typeof value === "string") return value;
  if (value === null) return "";
  return null;
}

const MAX_DESCRIBED_LENGTH = 200;

// For a log line only: YAML can build a cycle (`&a [*a]`), which throws, and an
// alias tree far larger than the file, which the bounded writer never expands.
function describeValue(value: unknown): string {
  try {
    return boundedJson(value, MAX_DESCRIBED_LENGTH) ?? String(value).slice(0, MAX_DESCRIBED_LENGTH);
  } catch {
    return Array.isArray(value) ? "[list]" : "[structure]";
  }
}

export interface SkillScheduleMeta {
  /** The `schedule:` text as written. */
  scheduleRaw: string;
  /** Null when `scheduleRaw` is not a schedule this parser accepts. */
  schedule: TaskSchedule | null;
  roleId: string | null;
  /** Null when `agent:` is not one of SKILL_AGENTS (a list or a map included); see `agentRaw`. */
  agent: SkillAgent | null;
  /** `agent:` as written (a structure as JSON), or null when the key is absent. */
  agentRaw: string | null;
}

/** The scheduling keys of a SKILL.md, or null when it asks for no schedule. */
export function readSkillScheduleMeta(rawSkillMd: string): SkillScheduleMeta | null {
  const parsed = parseFrontmatter(rawSkillMd);
  if (!parsed.hasHeader) return null;
  const scheduleRaw = frontmatterString(parsed.meta, "schedule");
  if (!scheduleRaw) return null;
  return {
    scheduleRaw,
    schedule: parseSkillSchedule(scheduleRaw),
    roleId: frontmatterString(parsed.meta, "roleId") || null,
    ...readAgent(parsed.meta),
  };
}

// Absent or blank means the default. Anything present that is not text — a list,
// a map — is refused rather than read as blank, or `agent: [codex]` would run on Claude.
function readAgent(meta: Record<string, unknown>): Pick<SkillScheduleMeta, "agent" | "agentRaw"> {
  if (!("agent" in meta)) return { agent: DEFAULT_SKILL_AGENT, agentRaw: null };
  const agentRaw = frontmatterString(meta, "agent");
  if (agentRaw === null) return { agent: null, agentRaw: describeValue(meta.agent) };
  const trimmed = agentRaw.trim();
  if (trimmed === "") return { agent: DEFAULT_SKILL_AGENT, agentRaw };
  return { agent: isSkillAgent(trimmed) ? trimmed : null, agentRaw };
}
