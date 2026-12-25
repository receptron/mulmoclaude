// Refetches that wait for an open form: a refetch that comes due mid-edit is
// held, not dropped, and runs once the edit ends, by save OR cancel. The pure
// decision lives in `../liveRefresh`.

import { watch, type Ref } from "vue";
import type { EditState } from "@mulmoclaude/core/collection";
import { dueRefetchAction, shouldFlushDeferredRefresh } from "../liveRefresh";

type Refetch = (slug: string) => Promise<unknown>;

export interface HeldRefetch {
  /** Run `now` for the collection an operation was started on. With a form open,
   *  run `held` once it closes instead. Nothing to do once the view has moved to
   *  another collection. */
  reloadUnlessEditing: (slug: string, now: Refetch, held: Refetch) => Promise<void>;
  /** The same for a change made elsewhere, always in place. */
  refetchForRemoteChange: (slug: string) => void;
  /** Forget a held refetch: the caller is about to read everything itself. */
  dropHeldRefetch: () => void;
}

interface UseHeldRefetchParams {
  activeSlug: Readonly<Ref<string | undefined>>;
  editing: Ref<EditState | null>;
  refreshItemsInPlace: Refetch;
}

export function useHeldRefetch({ activeSlug, editing, refreshItemsInPlace }: UseHeldRefetchParams): HeldRefetch {
  let heldRefetch: { slug: string; run: Refetch } | null = null;

  async function reloadUnlessEditing(slug: string, now: Refetch, held: Refetch): Promise<void> {
    const action = dueRefetchAction(editing.value !== null, activeSlug.value, slug);
    if (action === "defer") heldRefetch = { slug, run: held };
    if (action === "refresh") await now(slug);
  }

  function refetchForRemoteChange(slug: string): void {
    const action = dueRefetchAction(editing.value !== null, activeSlug.value, slug);
    // An operation's held refetch also reports its failure: keep it.
    if (action === "defer") heldRefetch ??= { slug, run: refreshItemsInPlace };
    if (action === "refresh") void refreshItemsInPlace(slug);
  }

  function dropHeldRefetch(): void {
    heldRefetch = null;
  }

  watch(activeSlug, dropHeldRefetch);

  watch(editing, (current) => {
    if (!heldRefetch || !shouldFlushDeferredRefresh(current !== null, heldRefetch.slug === activeSlug.value)) return;
    const { slug, run } = heldRefetch;
    dropHeldRefetch();
    void run(slug);
  });

  return { reloadUnlessEditing, refetchForRemoteChange, dropHeldRefetch };
}
