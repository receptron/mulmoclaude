// Live updates: refetch the active collection in place when the server reports a
// record change (agent writes mid-chat, another tab's UI write, a feed refresh,
// a host `spawn` successor — all ride the host's collection-change channel).
// `subscribeChanges` is an OPTIONAL host capability; without it the view keeps its
// manual-refresh behaviour.
//
// Debounced so a bulk write (N rows) collapses to one refetch, and DEFERRED (not
// dropped) while an inline/create edit is unsaved so a live refetch never clobbers
// the user's draft. A change that lands mid-edit is held by
// `./useHeldRefetch`; this is the timer + subscription lifecycle.

import { onUnmounted, watch, type Ref } from "vue";
import type { EditState } from "@mulmoclaude/core/collection";
import type { CollectionUi } from "../uiContext";
import { LIVE_REFRESH_DEBOUNCE_MS } from "../liveRefresh";
import { useHeldRefetch, type HeldRefetch } from "./useHeldRefetch";

interface UseLiveCollectionRefreshParams {
  activeSlug: Readonly<Ref<string | undefined>>;
  /** The unsaved-edit signal — a change arriving while this is set is deferred. */
  editing: Ref<EditState | null>;
  cui: CollectionUi;
  /** In-place refetch (parent-owned: it touches collection / items / render / the
   *  open detail). Called with the slug the change was for, or the current slug on
   *  a deferred flush. */
  refreshItemsInPlace: (slug: string) => Promise<unknown>;
}

export function useLiveCollectionRefresh({
  activeSlug,
  editing,
  cui,
  refreshItemsInPlace,
}: UseLiveCollectionRefreshParams): Pick<HeldRefetch, "reloadUnlessEditing" | "dropHeldRefetch"> {
  let changeUnsub: (() => void) | null = null;
  let liveRefreshTimer: ReturnType<typeof setTimeout> | undefined;
  const { reloadUnlessEditing, refetchForRemoteChange, dropHeldRefetch } = useHeldRefetch({ activeSlug, editing, refreshItemsInPlace });

  function clearLiveRefreshTimer(): void {
    if (liveRefreshTimer !== undefined) {
      clearTimeout(liveRefreshTimer);
      liveRefreshTimer = undefined;
    }
  }

  function onRemoteChange(slug: string): void {
    clearLiveRefreshTimer();
    liveRefreshTimer = setTimeout(() => {
      liveRefreshTimer = undefined;
      refetchForRemoteChange(slug);
    }, LIVE_REFRESH_DEBOUNCE_MS);
  }

  watch(
    activeSlug,
    (slug) => {
      changeUnsub?.();
      changeUnsub = null;
      clearLiveRefreshTimer();
      if (slug && cui.subscribeChanges) {
        changeUnsub = cui.subscribeChanges(slug, () => onRemoteChange(slug));
      }
    },
    { immediate: true },
  );

  onUnmounted(() => {
    changeUnsub?.();
    changeUnsub = null;
    clearLiveRefreshTimer();
  });

  return { reloadUnlessEditing, dropHeldRefetch };
}
