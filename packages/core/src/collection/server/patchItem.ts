import { applyRecordPatch, type RecordPatch } from "../core/recordPatch";
import { COMPUTED_TYPES, type CollectionItem, type CollectionSchema } from "../core/schema";
import type { LoadedCollection } from "./discoveredCollection";
import type { IoOptions } from "./io";
import { storeFor, type UpdateItemResult } from "./store";

export type PatchItemResult = UpdateItemResult | { kind: "read-only" };

/** A record without its host-computed fields. A legacy or raw-written record can
 *  hold a stale one, and writing it back would keep a forged value alive. */
export function withoutComputedFields(item: CollectionItem, schema: CollectionSchema): CollectionItem {
  return Object.fromEntries(
    Object.entries(item).filter(([key]) => {
      const spec = schema.fields[key];
      return !spec || !COMPUTED_TYPES.has(spec.type);
    }),
  );
}

/** Change some fields of a stored record and keep the others as they are now.
 *  A record that is gone is refused, never created. */
export async function patchItem(collection: LoadedCollection, itemId: string, patch: RecordPatch, opts: IoOptions = {}): Promise<PatchItemResult> {
  const { schema } = collection;
  const { update } = storeFor(collection, opts);
  if (!update) return { kind: "read-only" };
  if (schema.singleton && itemId !== schema.singleton) return { kind: "invalid-id", itemId };
  return update(itemId, (stored) => ({ ...withoutComputedFields(applyRecordPatch(stored, patch), schema), [schema.primaryKey]: itemId }));
}
