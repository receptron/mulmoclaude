// Pure SKILL.md parser. Given the raw file content, return the
// `description` (from YAML frontmatter) + body, plus optional
// `schedule` and `roleId` for auto-scheduling (#357 Phase 2).
//
// Minimal YAML: we only care about a few keys, so rather than
// pulling in a YAML parser we do line-by-line extraction.

import { LEADING_BLANK_LINES_PATTERN } from "../../utils/regex.js";
import { parseFrontmatter } from "@mulmoclaude/markdown-utils/markdown/frontmatter";
import { SCHEDULE_TYPES } from "@receptron/task-scheduler";
import { frontmatterString, parseSkillSchedule } from "@mulmoclaude/core/scheduler";

export interface SkillSchedule {
  /** "daily HH:MM" or "interval Ns/Nm/Nh" */
  raw: string;
  /** Parsed into task-manager-compatible shape */
  parsed: { type: typeof SCHEDULE_TYPES.daily; time: string } | { type: typeof SCHEDULE_TYPES.interval; intervalMs: number } | null;
}

export interface ParsedSkill {
  description: string;
  body: string;
  /** If present, this skill should be auto-scheduled */
  schedule?: SkillSchedule;
  /** Role to use when running the scheduled skill (default: "general") */
  roleId?: string;
}

/**
 * Parse a SKILL.md file. Returns null when:
 *  - the file has no frontmatter (no leading `---` fence)
 *  - the frontmatter is unterminated
 *  - there is no `description:` key
 *
 * An empty body is allowed (the skill may be just metadata for now).
 *
 * Built on the shared `parseFrontmatter` helper (#895 PR C) so the
 * envelope / scalar / quote handling matches the rest of the
 * codebase. Only `description`, `schedule`, and `roleId` are
 * extracted — extra keys in a SKILL.md file are silently ignored.
 */
export function parseSkillFrontmatter(raw: string): ParsedSkill | null {
  const parsed = parseFrontmatter(raw);
  if (!parsed.hasHeader) return null;

  const description = frontmatterString(parsed.meta, "description");
  if (description === null) return null;

  const scheduleRaw = frontmatterString(parsed.meta, "schedule");
  const roleId = frontmatterString(parsed.meta, "roleId");

  // Trim leading blank lines so the UI doesn't render an awkward
  // gap above the first heading. Pattern + ReDoS-safety rationale
  // lives in `server/utils/regex.ts`.
  const body = parsed.body.replace(LEADING_BLANK_LINES_PATTERN, "").trimEnd();

  const result: ParsedSkill = { description, body };
  if (scheduleRaw) {
    result.schedule = {
      raw: scheduleRaw,
      // Core owns the format, so every host reads `schedule:` the same way.
      parsed: parseSkillSchedule(scheduleRaw),
    };
  }
  if (roleId) result.roleId = roleId;
  return result;
}
