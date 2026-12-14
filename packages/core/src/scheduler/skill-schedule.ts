// What a SKILL.md says about running on a schedule: `schedule:`, `roleId:`
// and `agent:`. Pure, and shared by every host so the frontmatter means the
// same thing wherever the skill is picked up.

import { parseFrontmatter } from "@mulmoclaude/markdown-utils/markdown/frontmatter";
import { SCHEDULE_TYPES } from "@receptron/task-scheduler";
import type { TaskSchedule } from "./schedule-window.js";

const ONE_SECOND_MS = 1_000;
const ONE_MINUTE_MS = 60 * ONE_SECOND_MS;
const ONE_HOUR_MS = 60 * ONE_MINUTE_MS;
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
  if (intervalMs < MIN_INTERVAL_MS) return null;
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

export interface SkillScheduleMeta {
  /** The `schedule:` text as written. */
  scheduleRaw: string;
  /** Null when `scheduleRaw` is not a schedule this parser accepts. */
  schedule: TaskSchedule | null;
  roleId: string | null;
  /** Null when `agent:` names an agent outside SKILL_AGENTS; see `agentRaw`. */
  agent: SkillAgent | null;
  agentRaw: string | null;
}

/** The scheduling keys of a SKILL.md, or null when it asks for no schedule. */
export function readSkillScheduleMeta(rawSkillMd: string): SkillScheduleMeta | null {
  const parsed = parseFrontmatter(rawSkillMd);
  if (!parsed.hasHeader) return null;
  const scheduleRaw = frontmatterString(parsed.meta, "schedule");
  if (!scheduleRaw) return null;
  const agentRaw = frontmatterString(parsed.meta, "agent");
  return {
    scheduleRaw,
    schedule: parseSkillSchedule(scheduleRaw),
    roleId: frontmatterString(parsed.meta, "roleId") || null,
    agent: resolveAgent(agentRaw),
    agentRaw,
  };
}

function resolveAgent(agentRaw: string | null): SkillAgent | null {
  const trimmed = agentRaw?.trim() ?? "";
  if (trimmed === "") return DEFAULT_SKILL_AGENT;
  return isSkillAgent(trimmed) ? trimmed : null;
}
