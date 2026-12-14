// What a state.json holds, decided without I/O. Anything but a JSON object whose entries are
// objects is refused rather than read as empty: a caller that saves what it loaded would
// otherwise replace history it could not read.

import type { TaskExecutionState } from "./types.js";
import { emptyState } from "./types.js";

export type ParsedStates = Map<string, TaskExecutionState>;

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

function parseJson(raw: string, filePath: string): unknown {
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error(`scheduler state ${filePath} is not valid JSON: ${String(err)}`, { cause: err });
  }
}

function isStateRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPartialState(value: unknown): value is Partial<TaskExecutionState> {
  if (!isStateRecord(value)) return false;
  if ("taskId" in value && typeof value.taskId !== "string") return false;
  if ("totalRuns" in value && typeof value.totalRuns !== "number") return false;
  return true;
}
