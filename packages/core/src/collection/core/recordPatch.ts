// A change to one record as the fields it touches, so that a save leaves the
// rest of the stored record as it is.

import type { CollectionItem } from "./schema";

export interface RecordPatch {
  set: CollectionItem;
  /** Fields to remove. JSON drops `undefined`, so `set` cannot say it. */
  unset: string[];
  /** Fields to write only where the stored record has none. */
  fill?: CollectionItem;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((entry) => typeof entry === "string");

/** The patch in a request body, or null when the body is not one. */
export function parseRecordPatch(body: unknown): RecordPatch | null {
  if (!isPlainObject(body)) return null;
  const { set = {}, unset = [], fill = {} } = body;
  return isPlainObject(set) && isStringList(unset) && isPlainObject(fill) ? { set, unset, fill } : null;
}

/** What turns `before` into `after`. Both must come from the same builder: a
 *  value counts as unchanged when it serialises to the same text. */
export function recordPatchBetween(before: CollectionItem, after: CollectionItem): RecordPatch {
  const isSame = (key: string, value: unknown): boolean => Object.hasOwn(before, key) && JSON.stringify(before[key]) === JSON.stringify(value);
  return {
    set: Object.fromEntries(Object.entries(after).filter(([key, value]) => !isSame(key, value))),
    unset: Object.keys(before).filter((key) => !Object.hasOwn(after, key)),
  };
}

export function fieldPatch(key: string, value: unknown): RecordPatch {
  return value === undefined ? { set: {}, unset: [key] } : { set: Object.fromEntries([[key, value]]), unset: [] };
}

export function applyRecordPatch(stored: CollectionItem, patch: RecordPatch): CollectionItem {
  const removed = new Set(patch.unset);
  const kept = Object.entries({ ...patch.fill, ...stored }).filter(([key]) => !removed.has(key));
  return { ...Object.fromEntries(kept), ...patch.set };
}
