import { test } from "node:test";
import assert from "node:assert/strict";
import { SCHEDULE_TYPES } from "@receptron/task-scheduler";
import { DEFAULT_SKILL_AGENT, isSkillAgent, parseSkillSchedule, readSkillScheduleMeta } from "../../src/scheduler/skill-schedule.ts";

import { ONE_HOUR_MS, ONE_MINUTE_MS, ONE_SECOND_MS } from "../../src/scheduler/time-units.ts";

const skillMd = (frontmatter: string): string => `---\ndescription: d\n${frontmatter}\n---\nbody\n`;

test("parseSkillSchedule: daily HH:MM across the valid range", () => {
  assert.deepEqual(parseSkillSchedule("daily 00:00"), { type: SCHEDULE_TYPES.daily, time: "00:00" });
  assert.deepEqual(parseSkillSchedule("daily 23:59"), { type: SCHEDULE_TYPES.daily, time: "23:59" });
  assert.deepEqual(parseSkillSchedule("  daily   09:30 "), { type: SCHEDULE_TYPES.daily, time: "09:30" });
});

test("parseSkillSchedule: daily rejects out-of-range and malformed times", () => {
  for (const raw of ["daily 24:00", "daily 23:60", "daily 9:00", "daily 09:0", "daily 0900", "daily", "daily 09:00 extra", "Daily 09:00", "daily ０９:００"]) {
    assert.equal(parseSkillSchedule(raw), null, raw);
  }
});

test("parseSkillSchedule: interval in s, m and h", () => {
  assert.deepEqual(parseSkillSchedule("interval 10s"), { type: SCHEDULE_TYPES.interval, intervalMs: 10 * ONE_SECOND_MS });
  assert.deepEqual(parseSkillSchedule("interval 30m"), { type: SCHEDULE_TYPES.interval, intervalMs: 30 * ONE_MINUTE_MS });
  assert.deepEqual(parseSkillSchedule("interval 2h"), { type: SCHEDULE_TYPES.interval, intervalMs: 2 * ONE_HOUR_MS });
});

test("parseSkillSchedule: interval rejects no unit, zero, below the floor, negatives, fractions and unknown units", () => {
  for (const raw of [
    "interval 30",
    "interval 0s",
    "interval 0m",
    "interval 9s",
    "interval -5m",
    "interval 1.5h",
    "interval 5d",
    "interval m",
    "interval 5 m",
    "every 5m",
    "",
    `interval ${"9".repeat(400)}s`,
  ]) {
    assert.equal(parseSkillSchedule(raw), null, raw);
  }
});

test("readSkillScheduleMeta: no schedule key, an empty one, or no frontmatter asks for nothing", () => {
  assert.equal(readSkillScheduleMeta(skillMd("roleId: x")), null);
  assert.equal(readSkillScheduleMeta(skillMd("schedule:")), null);
  assert.equal(readSkillScheduleMeta('schedule: "daily 09:00"\n'), null);
  assert.equal(readSkillScheduleMeta(""), null);
});

test("readSkillScheduleMeta: a valid schedule with the default agent and no role", () => {
  assert.deepEqual(readSkillScheduleMeta(skillMd("schedule: daily 09:00")), {
    scheduleRaw: "daily 09:00",
    schedule: { type: SCHEDULE_TYPES.daily, time: "09:00" },
    roleId: null,
    agent: DEFAULT_SKILL_AGENT,
    agentRaw: null,
  });
});

test("readSkillScheduleMeta: an invalid schedule is reported, not dropped", () => {
  const meta = readSkillScheduleMeta(skillMd("schedule: daily 25:00"));
  assert.equal(meta?.schedule, null);
  assert.equal(meta?.scheduleRaw, "daily 25:00");
});

test("readSkillScheduleMeta: agent accepts the listed agents, defaults on empty, and rejects the rest", () => {
  const agentOf = (line: string) => readSkillScheduleMeta(skillMd(`schedule: interval 1h\n${line}`))?.agent;
  assert.equal(agentOf("agent: codex"), "codex");
  assert.equal(agentOf("agent: antigravity"), "antigravity");
  assert.equal(agentOf("agent: claude"), "claude");
  assert.equal(agentOf("agent:"), DEFAULT_SKILL_AGENT);
  assert.equal(agentOf("agent: ' codex '"), "codex");
  assert.equal(agentOf("agent: grok"), null);
  assert.equal(agentOf("agent: Codex"), null);
  assert.equal(agentOf("agent: 3"), null);
  assert.equal(agentOf("agent: [codex]"), null);
  assert.equal(agentOf("agent: { name: codex }"), null);
  assert.equal(agentOf("agent:\n  - claude"), null);
  assert.equal(readSkillScheduleMeta(skillMd("schedule: interval 1h\nagent: grok"))?.agentRaw, "grok");
  assert.equal(readSkillScheduleMeta(skillMd("schedule: interval 1h\nagent: [codex]"))?.agentRaw, '["codex"]');
  assert.equal(readSkillScheduleMeta(skillMd("schedule: interval 1h"))?.agentRaw, null);
});

const DESCRIBED_LENGTH = 200;

test("readSkillScheduleMeta: a structured agent is described up to the display length, a cycle reached early as a fallback", () => {
  const long = "x".repeat(DESCRIBED_LENGTH);
  const agentRawOf = (line: string) => readSkillScheduleMeta(skillMd(`schedule: interval 1h\n${line}`))?.agentRaw;
  assert.equal(agentRawOf(`agent: &a [${long}, *a]`), `["${long}`.slice(0, DESCRIBED_LENGTH));
  assert.equal(agentRawOf("agent: &a [*a]"), "[list]");
  assert.equal(agentRawOf("agent: &a { self: *a }"), "[structure]");
});

test("readSkillScheduleMeta: roleId is kept, and an empty one is none", () => {
  assert.equal(readSkillScheduleMeta(skillMd("schedule: interval 1h\nroleId: writer"))?.roleId, "writer");
  assert.equal(readSkillScheduleMeta(skillMd("schedule: interval 1h\nroleId:"))?.roleId, null);
});

test("isSkillAgent: only the listed agents", () => {
  assert.equal(isSkillAgent("claude"), true);
  assert.equal(isSkillAgent("cursor"), false);
  assert.equal(isSkillAgent(""), false);
});
