import { applyRecordPatch, type RecordPatch } from "../core/recordPatch";
import { COMPUTED_TYPES, type CollectionItem, type CollectionSchema } from "../core/schema";
import { withKeyedLock } from "../../utils/keyedLock.js";
import type { LoadedCollection } from "./discoveredCollection";
import type { IoOptions, WriteItemResult } from "./io";
import { safeRecordId } from "./paths";
import { storeFor } from "./store";

export type PatchItemResult = WriteItemResult | { kind: "not-found"; itemId: string } | { kind: "read-only" };

const patching = new Map<string, Promise<unknown>>();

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
 *  A record that is gone is refused, never created. One at a time per record, so
 *  that two patches both land; other writers do not wait for this. */
export async function patchItem(collection: LoadedCollection, itemId: string, patch: RecordPatch, opts: IoOptions = {}): Promise<PatchItemResult> {
  const store = storeFor(collection, opts);
  const { write } = store;
  if (!write) return { kind: "read-only" };
  if (safeRecordId(itemId) === null) return { kind: "invalid-id", itemId };
  return withKeyedLock(patching, JSON.stringify([collection.slug, collection.dataDir, itemId]), async () => {
    const stored = await store.read(itemId);
    if (!stored) return { kind: "not-found", itemId };
    const patched = withoutComputedFields(applyRecordPatch(stored, patch), collection.schema);
    return write(itemId, { ...patched, [collection.schema.primaryKey]: itemId });
  });
}
