import type { CollectionItem, ItemMutationResponse, RecordPatch } from "@mulmoclaude/core/collection";
import type { CollectionApiResult, CollectionUi } from "./uiContext";

/** Sends only what changed, where the host can take it. */
export function saveChanges(
  host: Pick<CollectionUi, "patchItem" | "updateItem">,
  slug: string,
  itemId: string,
  patch: RecordPatch,
  wholeRecord: CollectionItem,
): Promise<CollectionApiResult<ItemMutationResponse>> {
  return host.patchItem ? host.patchItem(slug, itemId, patch) : host.updateItem(slug, itemId, wholeRecord);
}
