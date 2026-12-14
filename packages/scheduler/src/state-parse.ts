// What a state.json holds, decided without I/O. Anything but a JSON object whose entries are
// task states is refused rather than read as empty: a caller that saves what it loaded would
// otherwise replace history it could not read.

import type { TaskExecutionState } from "./types.js";
import { emptyState, TASK_RESULTS } from "./types.js";

export type ParsedStates = Map<string, TaskExecutionState>;

type FieldCheck = (value: unknown) => boolean;

const isString: FieldCheck = (value) => typeof value === "string";
const isNullableString: FieldCheck = (value) => value === null || isString(value);
/** Catch-up plans from `lastRunAt`, and a string that is not a date makes it throw. */
const isNullableTimestamp: FieldCheck = (value) => value === null || (typeof value === "string" && Number.isFinite(Date.parse(value)));
const isCount: FieldCheck = (value) => typeof value === "number" && Number.isFinite(value);
const isNullableCount: FieldCheck = (value) => value === null || isCount(value);
const TASK_RESULT_VALUES: readonly unknown[] = Object.values(TASK_RESULTS);
const isNullableResult: FieldCheck = (value) => value === null || TASK_RESULT_VALUES.includes(value);

/** The form each field may take when present. An omitted field takes its empty-state default;
 *  a field not listed here is kept as written. */
const FIELD_CHECKS: Record<keyof TaskExecutionState, FieldCheck> = {
  taskId: isString,
  lastRunAt: isNullableTimestamp,
  lastRunResult: isNullableResult,
  lastRunDurationMs: isNullableCount,
  lastErrorMessage: isNullableString,
  consecutiveFailures: isCount,
  totalRuns: isCount,
  nextScheduledAt: isNullableString,
};

export function parseStateFile(raw: string, filePath: string): ParsedStates {
  const parsed = parseJson(raw, filePath);
  if (!isStateRecord(parsed)) throw new Error(`scheduler state ${filePath} is not a JSON object`);
  const states: ParsedStates = new Map();
  Object.entries(parsed).forEach(([taskId, entry]) => {
    if (!isPartialState(entry)) throw new Error(`scheduler state ${filePath} has a malformed entry for ${JSON.stringify(taskId)}`);
    states.set(taskId, { ...emptyState(taskId), ...entry });
  });
  return states;
}

/** The parser's own message quotes the text it failed on, which is the file's content, so it
 *  stays in `cause` and out of the message a host logs. */
function parseJson(raw: string, filePath: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`scheduler state ${filePath} is not valid JSON`, { cause: err });
  }
}

function isStateRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPartialState(value: unknown): value is Partial<TaskExecutionState> {
  if (!isStateRecord(value)) return false;
  return Object.entries(FIELD_CHECKS).every(([field, check]) => !(field in value) || check(value[field]));
}
